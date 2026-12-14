-- ============================================================================
-- ROOMLEDGER (SỔ TRỌ) — FULL DATABASE SCHEMA (COMPLETE BACKUP)
-- Bao gồm:
--   - 8 bảng (Rooms, Members, Cycles, Expenses, Splits, Transfers, Audit Logs, Push)
--   - Indexes tối ưu truy vấn
--   - Bảo mật RLS đầy đủ
--   - 12 hàm RPC (Dọn phòng trống, Tạo/Vào/Rời phòng, Ghi chi tiêu, Thanh toán, Bù trừ 2 chiều, Chốt kỳ, Push)
--   - Realtime (REPLICA IDENTITY FULL + Publication an toàn không trùng lặp)
-- ============================================================================


-- ==========================================
-- 1. KHỞI TẠO CÁC BẢNG (SCHEMA)
-- ==========================================

-- 1.1. Phòng trọ (Workspace)
CREATE TABLE public.rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  invite_code TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.2. Thành viên trong phòng (hỗ trợ Away Mode & Soft Leave)
CREATE TABLE public.room_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  bank_bin TEXT,
  bank_account_no TEXT,
  bank_account_name TEXT,
  is_away BOOLEAN NOT NULL DEFAULT false,
  away_until DATE,
  left_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(room_id, user_id)
);

-- 1.3. Kỳ chốt sổ
CREATE TABLE public.settlement_cycles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'settling', 'closed')),
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_one_open_cycle_per_room
  ON public.settlement_cycles (room_id)
  WHERE status = 'open';

-- 1.4. Khoản chi tiêu hằng ngày (soft-delete bằng deleted_at)
CREATE TABLE public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  cycle_id UUID NOT NULL REFERENCES public.settlement_cycles(id) ON DELETE RESTRICT,
  paid_by UUID NOT NULL REFERENCES public.room_members(id),
  title TEXT NOT NULL,
  total_amount INTEGER NOT NULL CHECK (total_amount > 0),
  receipt_url TEXT,
  spent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.5. Chi tiết chia tiền & trạng thái thanh toán theo từng khoản
CREATE TABLE public.expense_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.room_members(id),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'claimed', 'confirmed')),
  payment_method TEXT CHECK (payment_method IN ('bank', 'momo', 'zalopay', 'cash')),
  paid_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  UNIQUE(expense_id, member_id)
);

-- 1.6. Lệnh chuyển khoản chốt kỳ
CREATE TABLE public.settlement_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id UUID NOT NULL REFERENCES public.settlement_cycles(id) ON DELETE CASCADE,
  from_member_id UUID NOT NULL REFERENCES public.room_members(id),
  to_member_id UUID NOT NULL REFERENCES public.room_members(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  transfer_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'claimed', 'confirmed')),
  proof_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.7. Nhật ký chỉnh sửa minh bạch (Audit Log)
CREATE TABLE public.expense_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  actor_member_id UUID NOT NULL REFERENCES public.room_members(id),
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
  old_data JSONB,
  new_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.8. Thiết bị đăng ký nhận thông báo đẩy (Web Push)
CREATE TABLE public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, endpoint)
);

-- Indexes tối ưu truy vấn
CREATE INDEX idx_room_members_user ON public.room_members(user_id);
CREATE INDEX idx_expenses_room_cycle ON public.expenses(room_id, cycle_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_expense_splits_expense ON public.expense_splits(expense_id);
CREATE INDEX idx_settlement_transfers_cycle ON public.settlement_transfers(cycle_id);
CREATE INDEX idx_push_subscriptions_user ON public.push_subscriptions(user_id);


-- ==========================================
-- 2. HÀM HELPER & BẢO MẬT RLS
-- ==========================================

-- Chỉ tính là thành viên đang hoạt động khi left_at IS NULL
CREATE OR REPLACE FUNCTION public.is_room_member(p_room_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.room_members
    WHERE room_id = p_room_id
      AND user_id = auth.uid()
      AND left_at IS NULL
  );
$$;

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlement_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlement_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

-- ROOMS
CREATE POLICY "Members can view their rooms"
  ON public.rooms FOR SELECT
  USING (public.is_room_member(id));

CREATE POLICY "Members can update their rooms"
  ON public.rooms FOR UPDATE
  USING (public.is_room_member(id))
  WITH CHECK (public.is_room_member(id));

-- ROOM_MEMBERS
CREATE POLICY "Members can view room roster"
  ON public.room_members FOR SELECT
  USING (public.is_room_member(room_id));

CREATE POLICY "Members can update own profile"
  ON public.room_members FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- SETTLEMENT_CYCLES
CREATE POLICY "Members can view cycles"
  ON public.settlement_cycles FOR SELECT
  USING (public.is_room_member(room_id));

-- EXPENSES
CREATE POLICY "Members can view expenses"
  ON public.expenses FOR SELECT
  USING (public.is_room_member(room_id));

CREATE POLICY "Members can insert expenses in open cycle"
  ON public.expenses FOR INSERT
  WITH CHECK (
    public.is_room_member(room_id)
    AND EXISTS (
      SELECT 1 FROM public.settlement_cycles c
      WHERE c.id = cycle_id AND c.room_id = room_id AND c.status = 'open'
    )
  );

CREATE POLICY "Members can update expenses in open cycle"
  ON public.expenses FOR UPDATE
  USING (
    public.is_room_member(room_id)
    AND EXISTS (
      SELECT 1 FROM public.settlement_cycles c
      WHERE c.id = cycle_id AND c.room_id = room_id AND c.status = 'open'
    )
  );

-- EXPENSE_SPLITS
CREATE POLICY "Members can view splits"
  ON public.expense_splits FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.expenses e
      WHERE e.id = expense_id AND public.is_room_member(e.room_id)
    )
  );

-- SETTLEMENT_TRANSFERS
CREATE POLICY "Members can view transfers"
  ON public.settlement_transfers FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.settlement_cycles c
      WHERE c.id = cycle_id AND public.is_room_member(c.room_id)
    )
  );

CREATE POLICY "Involved members can update transfer status"
  ON public.settlement_transfers FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.room_members m
      WHERE m.user_id = auth.uid()
        AND (m.id = from_member_id OR m.id = to_member_id)
    )
  );

-- AUDIT LOGS
CREATE POLICY "Members can view audit logs"
  ON public.expense_audit_logs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.expenses e
      WHERE e.id = expense_id AND public.is_room_member(e.room_id)
    )
  );

-- PUSH SUBSCRIPTIONS
CREATE POLICY "Users manage own push subscriptions"
  ON public.push_subscriptions FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());


-- ==========================================
-- 3. CÁC HÀM RPC (ATOMIC TRANSACTIONS)
-- ==========================================

-- 3.1. Dọn vĩnh viễn các phòng trống (0 thành viên hoạt động) sau 30 ngày
CREATE OR REPLACE FUNCTION public.cleanup_abandoned_rooms()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted_count INTEGER;
BEGIN
  -- Xóa các phòng không còn thành viên nào (left_at IS NULL) và người rời cuối cùng đã rời > 30 ngày (hoặc phòng rỗng tạo > 30 ngày)
  -- Toàn bộ members, cycles, expenses, splits, transfers, audit_logs tự động CASCADE xóa sạch
  DELETE FROM public.rooms r
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.room_members rm
    WHERE rm.room_id = r.id
      AND rm.left_at IS NULL
  )
  AND COALESCE(
    (SELECT MAX(rm.left_at) FROM public.room_members rm WHERE rm.room_id = r.id),
    r.created_at
  ) < now() - interval '30 days';

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
  RETURN v_deleted_count;
END;
$$;

-- 3.2. Tạo phòng mới + tự thêm chủ phòng + mở kỳ đầu tiên
CREATE OR REPLACE FUNCTION public.create_room_with_owner(
  p_room_name TEXT,
  p_display_name TEXT,
  p_cycle_name TEXT DEFAULT 'Kỳ 1',
  p_bank_bin TEXT DEFAULT NULL,
  p_bank_account_no TEXT DEFAULT NULL,
  p_bank_account_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_room_id UUID;
  v_member_id UUID;
  v_cycle_id UUID;
  v_invite_code TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  PERFORM public.cleanup_abandoned_rooms();

  v_invite_code := upper(substr(md5(gen_random_uuid()::text), 1, 6));

  INSERT INTO public.rooms (name, invite_code)
  VALUES (trim(p_room_name), v_invite_code)
  RETURNING id INTO v_room_id;

  INSERT INTO public.room_members (
    room_id, user_id, display_name, role, bank_bin, bank_account_no, bank_account_name
  )
  VALUES (
    v_room_id, v_user_id, trim(p_display_name), 'admin', p_bank_bin, p_bank_account_no, p_bank_account_name
  )
  RETURNING id INTO v_member_id;

  INSERT INTO public.settlement_cycles (room_id, name, status)
  VALUES (v_room_id, trim(p_cycle_name), 'open')
  RETURNING id INTO v_cycle_id;

  RETURN jsonb_build_object(
    'room_id', v_room_id,
    'invite_code', v_invite_code,
    'member_id', v_member_id,
    'cycle_id', v_cycle_id
  );
END;
$$;

-- 3.3. Tham gia phòng bằng mã mời (hỗ trợ kích hoạt lại nếu từng rời phòng)
CREATE OR REPLACE FUNCTION public.join_room_by_code(
  p_invite_code TEXT,
  p_display_name TEXT,
  p_bank_bin TEXT DEFAULT NULL,
  p_bank_account_no TEXT DEFAULT NULL,
  p_bank_account_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_room_id UUID;
  v_member_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  PERFORM public.cleanup_abandoned_rooms();

  SELECT id INTO v_room_id
  FROM public.rooms
  WHERE invite_code = upper(trim(p_invite_code));

  IF v_room_id IS NULL THEN
    RAISE EXCEPTION 'Không tìm thấy phòng với mã mời này';
  END IF;

  SELECT id INTO v_member_id
  FROM public.room_members
  WHERE room_id = v_room_id AND user_id = v_user_id;

  IF v_member_id IS NULL THEN
    INSERT INTO public.room_members (
      room_id, user_id, display_name, role, bank_bin, bank_account_no, bank_account_name
    )
    VALUES (
      v_room_id, v_user_id, trim(p_display_name), 'member', p_bank_bin, p_bank_account_no, p_bank_account_name
    )
    RETURNING id INTO v_member_id;
  ELSE
    UPDATE public.room_members
    SET
      left_at = NULL,
      is_away = false,
      display_name = COALESCE(NULLIF(trim(p_display_name), ''), display_name),
      bank_bin = COALESCE(p_bank_bin, bank_bin),
      bank_account_no = COALESCE(p_bank_account_no, bank_account_no),
      bank_account_name = COALESCE(p_bank_account_name, bank_account_name)
    WHERE id = v_member_id;
  END IF;

  RETURN jsonb_build_object('room_id', v_room_id, 'member_id', v_member_id);
END;
$$;

-- 3.4. Rời phòng an toàn (soft-leave + tự chuyển quyền admin)
CREATE OR REPLACE FUNCTION public.leave_room(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member RECORD;
  v_next_admin_id UUID;
BEGIN
  SELECT id, role INTO v_member
  FROM public.room_members
  WHERE room_id = p_room_id
    AND user_id = auth.uid()
    AND left_at IS NULL;

  IF v_member IS NULL THEN
    RAISE EXCEPTION 'Bạn không còn là thành viên của phòng này';
  END IF;

  UPDATE public.room_members
  SET left_at = now(), is_away = true, role = 'member'
  WHERE id = v_member.id;

  IF v_member.role = 'admin' THEN
    SELECT id INTO v_next_admin_id
    FROM public.room_members
    WHERE room_id = p_room_id AND left_at IS NULL
    ORDER BY created_at ASC
    LIMIT 1;

    IF v_next_admin_id IS NOT NULL THEN
      UPDATE public.room_members SET role = 'admin' WHERE id = v_next_admin_id;
    END IF;
  END IF;

  RETURN jsonb_build_object('left', true, 'room_id', p_room_id);
END;
$$;

-- 3.5. Ghi chi tiêu + chia tiền (tự confirmed cho người ứng) + lưu Audit Log
CREATE OR REPLACE FUNCTION public.create_expense_with_splits(
  p_room_id UUID,
  p_paid_by UUID,
  p_title TEXT,
  p_total_amount INTEGER,
  p_splits JSONB,
  p_receipt_url TEXT DEFAULT NULL,
  p_spent_at TIMESTAMPTZ DEFAULT now()
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_member_id UUID;
  v_recent_count INTEGER;
  v_cycle_id UUID;
  v_expense_id UUID;
  v_splits_sum INTEGER;
  v_now TIMESTAMPTZ := now();
BEGIN
  SELECT id INTO v_actor_member_id
  FROM public.room_members
  WHERE room_id = p_room_id AND user_id = auth.uid() AND left_at IS NULL;

  IF v_actor_member_id IS NULL THEN
    RAISE EXCEPTION 'Bạn không thuộc phòng này';
  END IF;

  -- Chống spam tạo rác hàng loạt (vẫn thoải mái cho nhập gộp 15-20 món/lần)
  SELECT COUNT(*) INTO v_recent_count
  FROM public.expenses
  WHERE room_id = p_room_id
    AND created_at > now() - interval '5 minutes';

  IF v_recent_count >= 30 THEN
    RAISE EXCEPTION 'Phòng vừa ghi quá nhiều khoản trong 5 phút qua, vui lòng đợi lát nữa';
  END IF;

  SELECT id INTO v_cycle_id
  FROM public.settlement_cycles
  WHERE room_id = p_room_id AND status = 'open';

  IF v_cycle_id IS NULL THEN
    INSERT INTO public.settlement_cycles (room_id, name, status)
    VALUES (
      p_room_id,
      format(
        'Tháng %s/%s',
        EXTRACT(MONTH FROM timezone('Asia/Ho_Chi_Minh', now()))::INTEGER,
        EXTRACT(YEAR FROM timezone('Asia/Ho_Chi_Minh', now()))::INTEGER
      ),
      'open'
    )
    RETURNING id INTO v_cycle_id;
  END IF;

  SELECT COALESCE(SUM((x->>'amount')::INTEGER), 0) INTO v_splits_sum
  FROM jsonb_array_elements(p_splits) AS x;

  IF p_total_amount <= 0 OR v_splits_sum <> p_total_amount THEN
    RAISE EXCEPTION 'Tổng tiền chia (%) không khớp tổng hóa đơn (%)', v_splits_sum, p_total_amount;
  END IF;

  INSERT INTO public.expenses (room_id, cycle_id, paid_by, title, total_amount, receipt_url, spent_at, created_at)
  VALUES (p_room_id, v_cycle_id, p_paid_by, trim(p_title), p_total_amount, p_receipt_url, COALESCE(p_spent_at, v_now), v_now)
  RETURNING id INTO v_expense_id;

  INSERT INTO public.expense_splits (expense_id, member_id, amount, status, paid_at, confirmed_at)
  SELECT
    v_expense_id,
    (x->>'member_id')::UUID,
    (x->>'amount')::INTEGER,
    CASE WHEN (x->>'member_id')::UUID = p_paid_by THEN 'confirmed' ELSE 'unpaid' END,
    CASE WHEN (x->>'member_id')::UUID = p_paid_by THEN v_now ELSE NULL END,
    CASE WHEN (x->>'member_id')::UUID = p_paid_by THEN v_now ELSE NULL END
  FROM jsonb_array_elements(p_splits) AS x
  WHERE (x->>'amount')::INTEGER > 0;

  INSERT INTO public.expense_audit_logs (expense_id, actor_member_id, action, new_data)
  VALUES (
    v_expense_id,
    v_actor_member_id,
    'create',
    jsonb_build_object(
      'title', trim(p_title),
      'total_amount', p_total_amount,
      'paid_by', p_paid_by,
      'splits', p_splits
    )
  );

  RETURN v_expense_id;
END;
$$;

-- 3.6. Cập nhật trạng thái thanh toán theo từng khoản (chỉ ghi log khi hoàn tác confirmed -> unpaid)
CREATE OR REPLACE FUNCTION public.update_split_payment_status(
  p_split_id UUID,
  p_action TEXT,
  p_payment_method TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_split RECORD;
  v_actor_member_id UUID;
  v_target_name TEXT;
BEGIN
  SELECT s.*, e.room_id, e.paid_by
  INTO v_split
  FROM public.expense_splits s
  JOIN public.expenses e ON e.id = s.expense_id
  WHERE s.id = p_split_id AND e.deleted_at IS NULL;

  IF v_split IS NULL THEN
    RAISE EXCEPTION 'Không tìm thấy khoản chia này';
  END IF;

  IF v_split.member_id = v_split.paid_by THEN
    RAISE EXCEPTION 'Không thể thao tác thanh toán trên phần của chính người ứng tiền';
  END IF;

  SELECT id INTO v_actor_member_id
  FROM public.room_members
  WHERE room_id = v_split.room_id AND user_id = auth.uid() AND left_at IS NULL;

  IF v_actor_member_id IS NULL THEN
    RAISE EXCEPTION 'Bạn không thuộc phòng này';
  END IF;

  IF p_action = 'claim' THEN
    IF v_actor_member_id <> v_split.member_id THEN
      RAISE EXCEPTION 'Chỉ người nợ khoản này mới có thể báo đã thanh toán';
    END IF;
    UPDATE public.expense_splits
    SET
      status = 'claimed',
      payment_method = COALESCE(p_payment_method, 'bank'),
      paid_at = now()
    WHERE id = p_split_id;

  ELSIF p_action = 'confirm' THEN
    IF v_actor_member_id <> v_split.paid_by THEN
      RAISE EXCEPTION 'Chỉ người ứng tiền mới có thể xác nhận đã nhận';
    END IF;
    UPDATE public.expense_splits
    SET
      status = 'confirmed',
      payment_method = COALESCE(p_payment_method, payment_method, 'cash'),
      paid_at = COALESCE(paid_at, now()),
      confirmed_at = now()
    WHERE id = p_split_id;

  ELSIF p_action = 'reset' THEN
    IF v_split.status = 'confirmed' AND v_actor_member_id <> v_split.paid_by THEN
      RAISE EXCEPTION 'Chỉ người ứng tiền mới có thể hoàn tác khoản đã xác nhận';
    END IF;

    IF v_actor_member_id <> v_split.member_id AND v_actor_member_id <> v_split.paid_by THEN
      RAISE EXCEPTION 'Không có quyền hoàn tác khoản này';
    END IF;

    -- Chỉ ghi audit log khi hoàn tác khoản đã xác nhận (confirmed -> unpaid)
    IF v_split.status = 'confirmed' THEN
      SELECT display_name INTO v_target_name
      FROM public.room_members
      WHERE id = v_split.member_id;

      INSERT INTO public.expense_audit_logs (expense_id, actor_member_id, action, old_data, new_data)
      VALUES (
        v_split.expense_id,
        v_actor_member_id,
        'update',
        jsonb_build_object('event', 'reset_confirmed', 'status', 'confirmed', 'amount', v_split.amount),
        jsonb_build_object(
          'event', 'reset_confirmed',
          'status', 'unpaid',
          'amount', v_split.amount,
          'target_member_id', v_split.member_id,
          'target_name', v_target_name
        )
      );
    END IF;

    UPDATE public.expense_splits
    SET status = 'unpaid', payment_method = NULL, paid_at = NULL, confirmed_at = NULL
    WHERE id = p_split_id;

  ELSE
    RAISE EXCEPTION 'Hành động không hợp lệ';
  END IF;
END;
$$;

-- 3.7. Xóa khoản chi an toàn (xóa cứng nếu < 10 phút, xóa mềm + Audit Log nếu > 10 phút)
CREATE OR REPLACE FUNCTION public.soft_delete_expense(p_expense_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expense RECORD;
  v_actor RECORD;
  v_cycle_status TEXT;
BEGIN
  SELECT * INTO v_expense
  FROM public.expenses
  WHERE id = p_expense_id AND deleted_at IS NULL;

  IF v_expense IS NULL THEN
    RAISE EXCEPTION 'Khoản chi không tồn tại hoặc đã bị xóa';
  END IF;

  SELECT id, role INTO v_actor
  FROM public.room_members
  WHERE room_id = v_expense.room_id
    AND user_id = auth.uid()
    AND left_at IS NULL;

  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Bạn không thuộc phòng này';
  END IF;

  IF v_actor.id <> v_expense.paid_by AND v_actor.role <> 'admin' THEN
    RAISE EXCEPTION 'Chỉ người ứng tiền hoặc trưởng phòng mới được xóa khoản chi này';
  END IF;

  SELECT status INTO v_cycle_status
  FROM public.settlement_cycles
  WHERE id = v_expense.cycle_id;

  IF v_cycle_status <> 'open' THEN
    RAISE EXCEPTION 'Không thể xóa khoản chi thuộc kỳ đã chốt';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.expense_splits
    WHERE expense_id = p_expense_id
      AND member_id <> v_expense.paid_by
      AND status IN ('claimed', 'confirmed')
  ) THEN
    RAISE EXCEPTION 'Không thể xóa vì đã có thành viên thanh toán. Hãy hoàn tác về Chưa trả trước.';
  END IF;

  -- Nếu mới tạo trong vòng 10 phút -> xóa cứng luôn (tự cascade splits & audit logs, 0 byte rác)
  IF v_expense.created_at > now() - interval '10 minutes' THEN
    DELETE FROM public.expenses WHERE id = p_expense_id;
    RETURN;
  END IF;

  -- Nếu đã tạo quá 10 phút -> xóa mềm + lưu nhật ký minh bạch
  UPDATE public.expenses
  SET deleted_at = now()
  WHERE id = p_expense_id;

  INSERT INTO public.expense_audit_logs (expense_id, actor_member_id, action, old_data)
  VALUES (
    p_expense_id,
    v_actor.id,
    'delete',
    jsonb_build_object(
      'title', v_expense.title,
      'total_amount', v_expense.total_amount,
      'paid_by', v_expense.paid_by
    )
  );
END;
$$;

-- 3.8. Bù trừ & chốt công nợ theo cặp (Pairwise Netting) cho cả 2 chiều nợ (bao gồm cả hòa 0đ và hoàn lại)
CREATE OR REPLACE FUNCTION public.settle_pairwise_net_splits(
  p_room_id UUID,
  p_counterpart_member_id UUID,
  p_split_ids UUID[],
  p_action TEXT, -- 'claim' | 'confirm' | 'revert'
  p_payment_method TEXT DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_member_id UUID;
  v_now TIMESTAMPTZ := now();
  v_updated_count INTEGER := 0;
  v_actor_receivable BIGINT := 0;
  v_actor_payable BIGINT := 0;
  v_is_tie BOOLEAN := FALSE;
BEGIN
  IF p_split_ids IS NULL OR array_length(p_split_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'Danh sách khoản chia không được rỗng';
  END IF;

  SELECT id INTO v_actor_member_id
  FROM public.room_members
  WHERE room_id = p_room_id
    AND user_id = auth.uid()
    AND left_at IS NULL;

  IF v_actor_member_id IS NULL THEN
    RAISE EXCEPTION 'Bạn không thuộc phòng này';
  END IF;

  IF p_counterpart_member_id = v_actor_member_id THEN
    RAISE EXCEPTION 'Không thể tự bù trừ công nợ với chính mình';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.room_members
    WHERE id = p_counterpart_member_id
      AND room_id = p_room_id
  ) THEN
    RAISE EXCEPTION 'Thành viên đối ứng không thuộc phòng này';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(p_split_ids) AS req_id
    LEFT JOIN public.expense_splits s ON s.id = req_id
    LEFT JOIN public.expenses e ON e.id = s.expense_id
    WHERE s.id IS NULL
      OR e.id IS NULL
      OR e.room_id <> p_room_id
      OR e.deleted_at IS NOT NULL
      OR NOT (
        (e.paid_by = p_counterpart_member_id AND s.member_id = v_actor_member_id)
        OR (e.paid_by = v_actor_member_id AND s.member_id = p_counterpart_member_id)
      )
  ) THEN
    RAISE EXCEPTION 'Phát hiện khoản chia không hợp lệ trong cặp bù trừ';
  END IF;

  -- Serialize concurrent actions on the same settlement snapshot so a pair
  -- cannot be partially claimed/confirmed by overlapping requests.
  PERFORM s.id
  FROM public.expense_splits s
  WHERE s.id = ANY(p_split_ids)
  ORDER BY s.id
  FOR UPDATE;

  SELECT
    COALESCE(SUM(CASE WHEN e.paid_by = v_actor_member_id AND s.member_id = p_counterpart_member_id AND s.status <> 'confirmed' THEN s.amount ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN e.paid_by = p_counterpart_member_id AND s.member_id = v_actor_member_id AND s.status <> 'confirmed' THEN s.amount ELSE 0 END), 0)
  INTO v_actor_receivable, v_actor_payable
  FROM public.expense_splits s
  JOIN public.expenses e ON e.id = s.expense_id
  WHERE s.id = ANY(p_split_ids);

  IF v_actor_receivable = 0 AND v_actor_payable = 0 THEN
    RAISE EXCEPTION 'Các khoản chia này đã được chốt trước đó';
  END IF;

  v_is_tie := (v_actor_receivable = v_actor_payable);

  IF p_action = 'claim' THEN
    IF NOT v_is_tie AND v_actor_payable < v_actor_receivable THEN
      RAISE EXCEPTION 'Chỉ người đang nợ ròng mới có thể báo đã thanh toán bù trừ';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.expense_splits s
      WHERE s.id = ANY(p_split_ids)
        AND s.status = 'claimed'
    ) THEN
      RAISE EXCEPTION 'Đã có yêu cầu bù trừ đang chờ xác nhận';
    END IF;

    -- Mark the complete split set as claimed so this becomes an immutable
    -- settlement snapshot. New expenses stay unpaid and are handled later.
    UPDATE public.expense_splits s
    SET
      status = 'claimed',
      payment_method = CASE
        WHEN s.member_id = v_actor_member_id
          AND EXISTS (
            SELECT 1
            FROM public.expenses e
            WHERE e.id = s.expense_id
              AND e.paid_by = p_counterpart_member_id
          )
          THEN COALESCE(p_payment_method, CASE WHEN v_is_tie THEN 'cash' ELSE 'bank' END)
        ELSE NULL
      END,
      paid_at = v_now
    WHERE s.id = ANY(p_split_ids)
      AND s.status = 'unpaid';

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count <> cardinality(p_split_ids) THEN
      RAISE EXCEPTION 'Các khoản bù trừ đã thay đổi. Vui lòng tải lại trước khi thử lại';
    END IF;

  ELSIF p_action = 'confirm' THEN
    IF v_is_tie THEN
      -- Trường hợp hòa 0đ: chỉ thành viên CÒN LẠI (không phải người vừa bấm claim) mới được xác nhận
      IF NOT EXISTS (
        SELECT 1
        FROM public.expense_splits s
        WHERE s.id = ANY(p_split_ids)
          AND s.member_id = p_counterpart_member_id
          AND s.status = 'claimed'
      ) THEN
        RAISE EXCEPTION 'Chỉ thành viên còn lại mới có thể xác nhận hoàn tất chốt hòa';
      END IF;
    ELSE
      IF v_actor_receivable < v_actor_payable THEN
        RAISE EXCEPTION 'Chỉ người nhận tiền ròng mới có thể xác nhận hoàn tất bù trừ';
      END IF;
      IF NOT EXISTS (
        SELECT 1
        FROM public.expense_splits s
        WHERE s.id = ANY(p_split_ids)
          AND s.member_id = p_counterpart_member_id
          AND s.status = 'claimed'
      ) THEN
        RAISE EXCEPTION 'Chỉ xác nhận sau khi người nợ ròng báo đã chuyển tiền';
      END IF;
    END IF;

    UPDATE public.expense_splits s
    SET
      status = 'confirmed',
      payment_method = COALESCE(p_payment_method, s.payment_method, 'cash'),
      paid_at = COALESCE(s.paid_at, v_now),
      confirmed_at = v_now
    WHERE s.id = ANY(p_split_ids)
      AND s.status IN ('unpaid', 'claimed');

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count <> cardinality(p_split_ids) THEN
      RAISE EXCEPTION 'Không thể chốt đủ cả hai chiều công nợ. Vui lòng tải lại';
    END IF;

  ELSIF p_action = 'revert' THEN
    UPDATE public.expense_splits s
    SET
      status = 'unpaid',
      payment_method = NULL,
      paid_at = NULL
    WHERE s.id = ANY(p_split_ids)
      AND s.status = 'claimed';

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count = 0 THEN
      RAISE EXCEPTION 'Không có khoản đang chờ duyệt để hoàn lại';
    END IF;

  ELSE
    RAISE EXCEPTION 'Hành động bù trừ không hợp lệ';
  END IF;

  RETURN v_updated_count;
END;
$$;

-- 3.9. Chốt sổ kỳ & mở kỳ mới (dự phòng cho chế độ chốt kỳ)
CREATE OR REPLACE FUNCTION public.close_cycle_and_open_next(
  p_room_id UUID,
  p_next_cycle_name TEXT,
  p_transfers JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_cycle_id UUID;
  v_new_cycle_id UUID;
  v_has_transfers BOOLEAN;
BEGIN
  IF NOT public.is_room_member(p_room_id) THEN
    RAISE EXCEPTION 'Bạn không thuộc phòng này';
  END IF;

  SELECT id INTO v_old_cycle_id
  FROM public.settlement_cycles
  WHERE room_id = p_room_id AND status = 'open'
  FOR UPDATE;

  IF v_old_cycle_id IS NULL THEN
    RAISE EXCEPTION 'Không tìm thấy kỳ đang mở để chốt sổ';
  END IF;

  v_has_transfers := (p_transfers IS NOT NULL AND jsonb_array_length(p_transfers) > 0);

  UPDATE public.settlement_cycles
  SET
    status = CASE WHEN v_has_transfers THEN 'settling' ELSE 'closed' END,
    closed_at = now()
  WHERE id = v_old_cycle_id;

  IF v_has_transfers THEN
    INSERT INTO public.settlement_transfers (
      cycle_id, from_member_id, to_member_id, amount, transfer_code
    )
    SELECT
      v_old_cycle_id,
      (t->>'from_member_id')::UUID,
      (t->>'to_member_id')::UUID,
      (t->>'amount')::INTEGER,
      t->>'transfer_code'
    FROM jsonb_array_elements(p_transfers) AS t;
  END IF;

  INSERT INTO public.settlement_cycles (room_id, name, status)
  VALUES (p_room_id, trim(p_next_cycle_name), 'open')
  RETURNING id INTO v_new_cycle_id;

  RETURN jsonb_build_object(
    'closed_cycle_id', v_old_cycle_id,
    'new_cycle_id', v_new_cycle_id
  );
END;
$$;

-- 3.10. Tự động chuyển sang kỳ tháng mới theo giờ Việt Nam (UTC+7), chống tạo trùng nguyên tử
CREATE OR REPLACE FUNCTION public.ensure_current_month_cycle(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_vn_now TIMESTAMP;
  v_cur_year INTEGER;
  v_cur_month INTEGER;
  v_cur_ym_val INTEGER;
  v_cur_name TEXT;
  v_open_cycle public.settlement_cycles%ROWTYPE;
  v_match TEXT[];
  v_open_year INTEGER;
  v_open_month INTEGER;
  v_open_ym_val INTEGER;
  v_fallback_ts TIMESTAMP;
  v_new_cycle_id UUID;
BEGIN
  IF NOT public.is_room_member(p_room_id) THEN
    RAISE EXCEPTION 'Bạn không thuộc phòng này';
  END IF;

  -- Khóa hàng phòng để chống race condition khi 2 thành viên mở app cùng lúc đầu tháng
  PERFORM 1 FROM public.rooms WHERE id = p_room_id FOR UPDATE;

  v_vn_now := timezone('Asia/Ho_Chi_Minh', now());
  v_cur_year := EXTRACT(YEAR FROM v_vn_now)::INTEGER;
  v_cur_month := EXTRACT(MONTH FROM v_vn_now)::INTEGER;
  v_cur_ym_val := v_cur_year * 12 + v_cur_month;
  v_cur_name := format('Tháng %s/%s', v_cur_month, v_cur_year);

  SELECT * INTO v_open_cycle
  FROM public.settlement_cycles
  WHERE room_id = p_room_id AND status = 'open'
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_open_cycle.id IS NULL THEN
    INSERT INTO public.settlement_cycles (room_id, name, status)
    VALUES (p_room_id, v_cur_name, 'open')
    RETURNING id INTO v_new_cycle_id;

    -- Tự động dọn rác các khoản đã xóa mềm quá 30 ngày của phòng
    DELETE FROM public.expenses
    WHERE room_id = p_room_id
      AND deleted_at IS NOT NULL
      AND deleted_at < now() - interval '30 days';

    RETURN jsonb_build_object(
      'cycle_id', v_new_cycle_id,
      'name', v_cur_name,
      'rolled_over', true
    );
  END IF;

  v_match := regexp_match(
    v_open_cycle.name,
    '(?:Tháng[[:space:]]*)?([0-9]{1,2})[[:space:]]*/[[:space:]]*([0-9]{4})',
    'i'
  );

  IF v_match IS NOT NULL
    AND v_match[1]::INTEGER BETWEEN 1 AND 12
    AND v_match[2]::INTEGER BETWEEN 2000 AND 2100 THEN
    v_open_month := v_match[1]::INTEGER;
    v_open_year := v_match[2]::INTEGER;
  ELSE
    v_fallback_ts := timezone('Asia/Ho_Chi_Minh', v_open_cycle.created_at);
    v_open_month := EXTRACT(MONTH FROM v_fallback_ts)::INTEGER;
    v_open_year := EXTRACT(YEAR FROM v_fallback_ts)::INTEGER;
  END IF;

  v_open_ym_val := v_open_year * 12 + v_open_month;

  -- Chỉ tự nhảy khi tháng thực tế mới hơn kỳ đang mở (không lùi kỳ tương lai)
  IF v_open_ym_val < v_cur_ym_val THEN
    UPDATE public.settlement_cycles
    SET status = 'closed', closed_at = COALESCE(closed_at, now())
    WHERE id = v_open_cycle.id;

    INSERT INTO public.settlement_cycles (room_id, name, status)
    VALUES (p_room_id, v_cur_name, 'open')
    RETURNING id INTO v_new_cycle_id;

    -- Tự động dọn rác các khoản đã xóa mềm quá 30 ngày của phòng
    DELETE FROM public.expenses
    WHERE room_id = p_room_id
      AND deleted_at IS NOT NULL
      AND deleted_at < now() - interval '30 days';

    RETURN jsonb_build_object(
      'cycle_id', v_new_cycle_id,
      'name', v_cur_name,
      'rolled_over', true
    );
  END IF;

  RETURN jsonb_build_object(
    'cycle_id', v_open_cycle.id,
    'name', v_open_cycle.name,
    'rolled_over', false
  );
END;
$$;

-- 3.11. Lấy danh sách thiết bị đích nhận Web Push trong cùng phòng
CREATE OR REPLACE FUNCTION public.get_room_push_subscriptions(
  p_room_id UUID,
  p_target_member_ids UUID[],
  p_include_self BOOLEAN DEFAULT false
)
RETURNS TABLE (
  endpoint TEXT,
  p256dh TEXT,
  auth TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT DISTINCT ps.endpoint, ps.p256dh, ps.auth
  FROM public.push_subscriptions ps
  JOIN public.room_members rm ON rm.user_id = ps.user_id
  WHERE public.is_room_member(p_room_id)
    AND rm.room_id = p_room_id
    AND rm.left_at IS NULL
    AND rm.id = ANY(p_target_member_ids)
    AND (p_include_self OR rm.user_id <> auth.uid());
$$;

-- 3.12. Tự dọn thiết bị Push đã tắt quyền hoặc hết hạn (HTTP 404/410)
CREATE OR REPLACE FUNCTION public.remove_expired_push_subscription(p_endpoint TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  DELETE FROM public.push_subscriptions
  WHERE endpoint = p_endpoint;
END;
$$;


-- ==========================================
-- 4. CẤU HÌNH REALTIME ĐỒNG BỘ HAI CHIỀU
-- ==========================================

-- Bật REPLICA IDENTITY FULL để nhận đầy đủ sự kiện UPDATE/DELETE kèm RLS
ALTER TABLE public.rooms REPLICA IDENTITY FULL;
ALTER TABLE public.room_members REPLICA IDENTITY FULL;
ALTER TABLE public.expenses REPLICA IDENTITY FULL;
ALTER TABLE public.expense_splits REPLICA IDENTITY FULL;
ALTER TABLE public.settlement_transfers REPLICA IDENTITY FULL;

-- Thêm các bảng vào publication supabase_realtime (chống trùng lặp)
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'rooms',
    'room_members',
    'expenses',
    'expense_splits',
    'settlement_transfers'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;
