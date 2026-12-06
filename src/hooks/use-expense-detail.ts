"use client";

import { createClient } from "@/lib/supabase/client";
import { fetchExpenseAuditLogs } from "@/lib/supabase/room-service";
import type {
  ExpenseAuditLog,
  ExpenseItem,
  ExpenseSplit,
  PaymentMethod,
} from "@/types";
import { useEffect, useMemo, useRef, useState } from "react";

interface UseExpenseDetailParams {
  expenses: ExpenseItem[];
  optimisticUpdateSplitStatus: (
    splitId: string,
    action: "claim" | "confirm" | "reset",
    paymentMethod?: PaymentMethod | null,
  ) => Promise<{ error: string | null }>;
  optimisticDeleteExpense: (
    expenseId: string,
  ) => Promise<{ error: string | null }>;
}

/**
 * Shared state and handlers for opening ExpenseDetailModal, syncing audit logs
 * reactively with Realtime updates, and running split/soft-delete actions.
 */
export function useExpenseDetail({
  expenses,
  optimisticUpdateSplitStatus,
  optimisticDeleteExpense,
}: UseExpenseDetailParams) {
  const [selectedExpense, setSelectedExpense] = useState<ExpenseItem | null>(
    null,
  );
  const [logsState, setLogsState] = useState<{
    expenseId: string;
    logs: ExpenseAuditLog[];
  }>({ expenseId: "", logs: [] });
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busySplitAction, setBusySplitAction] = useState<{
    splitId: string;
    type: "confirm" | "reset";
  } | null>(null);
  const deleteInFlightRef = useRef(false);
  const splitActionInFlightRef = useRef(false);

  const activeSelectedExpense = useMemo(() => {
    if (!selectedExpense) return null;
    return expenses.find((e) => e.id === selectedExpense.id) ?? null;
  }, [expenses, selectedExpense]);

  const selectedExpenseRefreshKey = useMemo(() => {
    if (!activeSelectedExpense) return "";
    return `${activeSelectedExpense.id}:${activeSelectedExpense.splits
      .map((s) => `${s.id}:${s.status}`)
      .join(",")}`;
  }, [activeSelectedExpense]);

  useEffect(() => {
    if (!activeSelectedExpense) return;
    let active = true;
    const targetExpenseId = activeSelectedExpense.id;

    async function loadAuditLogs() {
      const supabase = createClient();
      const logs = await fetchExpenseAuditLogs(supabase, targetExpenseId);
      if (active) {
        setLogsState({ expenseId: targetExpenseId, logs });
      }
    }

    void loadAuditLogs();
    return () => {
      active = false;
    };
  }, [activeSelectedExpense, selectedExpenseRefreshKey]);

  const auditLogs =
    activeSelectedExpense && logsState.expenseId === activeSelectedExpense.id
      ? logsState.logs
      : [];
  const loadingLogs =
    Boolean(activeSelectedExpense) &&
    logsState.expenseId !== activeSelectedExpense?.id;

  function openExpenseDetail(expense: ExpenseItem) {
    setSelectedExpense(expense);
    setDeleteError(null);
  }

  function closeExpenseDetail() {
    setSelectedExpense(null);
  }

  async function handleSoftDelete(expenseId: string) {
    if (deleteInFlightRef.current || deletingId) return;
    deleteInFlightRef.current = true;
    setDeleteError(null);
    setDeletingId(expenseId);

    try {
      const { error } = await optimisticDeleteExpense(expenseId);
      if (error) {
        setDeleteError(error);
        return;
      }

      setSelectedExpense(null);
    } finally {
      deleteInFlightRef.current = false;
      setDeletingId(null);
    }
  }

  async function handleSplitAction(
    split: ExpenseSplit,
    action: "confirm" | "reset",
  ): Promise<string | null> {
    if (splitActionInFlightRef.current || busySplitAction !== null) return null;
    splitActionInFlightRef.current = true;
    setBusySplitAction({ splitId: split.id, type: action });
    try {
      const targetExpenseId = split.expense_id;
      const { error } = await optimisticUpdateSplitStatus(
        split.id,
        action,
        action === "reset" ? null : (split.payment_method ?? "cash"),
      );
      if (!error) {
        const supabase = createClient();
        const logs = await fetchExpenseAuditLogs(supabase, targetExpenseId);
        setLogsState({ expenseId: targetExpenseId, logs });
      }
      return error;
    } finally {
      splitActionInFlightRef.current = false;
      setBusySplitAction(null);
    }
  }

  return {
    activeSelectedExpense,
    auditLogs,
    loadingLogs,
    deletingId,
    deleteError,
    busySplitAction,
    openExpenseDetail,
    closeExpenseDetail,
    handleSoftDelete,
    handleSplitAction,
  };
}
