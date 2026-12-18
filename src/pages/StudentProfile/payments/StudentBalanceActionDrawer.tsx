import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { MdKeyboardArrowDown } from "react-icons/md";
import { RightDrawer } from "../../../components/RightDrawer";
import { DatePickerField } from "../../SingleGroup/DatePickerField";
import { useToast } from "../../../Context/ToastContext";
import { isCompletedPaymentStatus, useReturnPaymentMoneyMutation } from "../../../app/api/financeApi";
import { useStudentPaymentsQuery, useWriteOffStudentMutation } from "../../../app/api/studentsApi";
import type { StudentGroupMembership } from "../../../app/api/studentsApi/types";
import { extractApiError } from "../../../utils/extractApiError";
import { todayLocalISO } from "../../../utils/localDate";
import { submitOnEnter } from "../../../utils/submitOnEnter";

export type BalanceAction = "return" | "writeoff";

const inputStyle: React.CSSProperties = {
  width: "100%", border: "1px solid var(--color-border)", borderRadius: 8, padding: "10px 12px",
  fontSize: 13, color: "var(--color-text-primary)", outline: "none", boxSizing: "border-box",
  background: "var(--color-surface)", fontFamily: "inherit",
};
const labelStyle: React.CSSProperties = {
  fontSize: 13, fontWeight: 500, color: "var(--color-text-primary)", marginBottom: 6, display: "block",
};
const hintStyle: React.CSSProperties = { fontSize: 12, color: "var(--color-text-muted)", marginTop: 6, lineHeight: 1.45 };

const todayISO = todayLocalISO;

// "Return money" returns a selected completed payment in full. "Write-off"
// forgives part of the debt without moving cash.
export const StudentBalanceActionDrawer = ({
  action, onClose, studentId, studentName, memberships,
}: {
  action: BalanceAction | null;
  onClose: () => void;
  studentId: string;
  studentName: string;
  memberships: StudentGroupMembership[];
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const open = action !== null;
  const isReturn = action === "return";

  const [returnPaymentMoney, { isLoading: isReturning }] = useReturnPaymentMoneyMutation();
  const [writeOff, { isLoading: isWritingOff }] = useWriteOffStudentMutation();
  const isSaving = isReturning || isWritingOff;
  const {
    currentData: paymentsData,
    isFetching: isPaymentsFetching,
    isError: isPaymentsError,
    error: paymentsError,
  } = useStudentPaymentsQuery(
    { id: studentId, page: 1, limit: 50 },
    { skip: !open || !isReturn || !studentId },
  );
  const returnablePayments = useMemo(
    () => (paymentsData?.rows ?? []).filter((payment) =>
      payment.id && payment.amount > 0 && isCompletedPaymentStatus(payment.status),
    ),
    [paymentsData],
  );

  const [amount, setAmount] = useState("");
  const [paymentId, setPaymentId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAmount(""); setPaymentId(""); setGroupId(""); setDate(todayISO()); setComment(""); setError(null);
  }, [open, action]);

  useEffect(() => {
    if (!open || !isReturn) return;
    setPaymentId((current) => {
      if (current && returnablePayments.some((payment) => payment.id === current)) return current;
      return returnablePayments.length === 1 ? returnablePayments[0].id : "";
    });
  }, [open, isReturn, returnablePayments]);

  const title = isReturn
    ? t("studentPayments.actions.returnMoney", "Return money")
    : t("studentPayments.actions.writeOff", "Write-off");

  const fail = (err: unknown, fallback: string) => {
    const detail = extractApiError(err);
    const message = detail ? `${fallback}: ${detail}` : fallback;
    setError(message);
    toast.error(message);
  };

  const handleSubmit = async () => {
    setError(null);
    if (isReturn) {
      if (isPaymentsError || isPaymentsFetching) return;
      if (!paymentId || !returnablePayments.some((payment) => payment.id === paymentId)) {
        setError(t("studentPayments.actions.selectPayment", "Select an active payment to return"));
        return;
      }
      try {
        await returnPaymentMoney(paymentId).unwrap();
        toast.success(t("studentPayments.actions.returnDone", "Money returned"));
        onClose();
      } catch (err) {
        fail(err, t("studentPayments.actions.returnError", "Failed to return the money"));
      }
      return;
    }

    const value = Number(amount);
    if (!amount || !Number.isFinite(value) || value <= 0) {
      setError(t("addPayment.errors.amount", "Enter a valid amount"));
      return;
    }

    if (!comment.trim()) { setError(t("studentPayments.debt.reasonRequired", "Enter the reason for the change")); return; }
    try {
      await writeOff({
        id: studentId,
        amount: value,
        reason: comment.trim(),
        groupId: groupId || undefined,
        date: date || undefined,
      }).unwrap();
      toast.success(t("studentPayments.actions.writeOffDone", "Amount written off"));
      onClose();
    } catch (err) {
      fail(err, t("studentPayments.actions.writeOffError", "Failed to write off the amount"));
    }
  };

  return (
    <RightDrawer
      open={open}
      onClose={() => !isSaving && onClose()}
      title={title}
      width={440}
      onKeyDown={submitOnEnter(handleSubmit, isSaving)}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div>
          <label style={labelStyle}>{t("addPayment.student", "Student")}</label>
          <div style={{ ...inputStyle, background: "var(--color-surface-alt)", color: "var(--color-text-secondary)" }}>{studentName}</div>
        </div>

        {isReturn ? (
          <div>
            <label style={labelStyle}>{t("studentPayments.actions.paymentToReturn", "Payment to return")}</label>
            {isPaymentsFetching ? (
              <div style={hintStyle}>{t("common.loading", "Loading payments...")}</div>
            ) : isPaymentsError ? (
              <div style={{ fontSize: 13, color: "#d93f4f" }}>
                {extractApiError(paymentsError) || t("studentPayments.actions.paymentsLoadError", "Failed to load payments")}
              </div>
            ) : returnablePayments.length === 0 ? (
              <div style={hintStyle}>{t("studentPayments.actions.noPaymentsToReturn", "No active payments are available to return.")}</div>
            ) : (
              <select
                value={paymentId}
                onChange={(e) => setPaymentId(e.target.value)}
                style={{ ...inputStyle, appearance: "none" }}
              >
                <option value="">{t("studentPayments.actions.selectPayment", "Select a payment")}</option>
                {returnablePayments.map((payment) => (
                  <option key={payment.id} value={payment.id}>
                    {[payment.date?.slice(0, 10), payment.amount.toLocaleString("ru-RU"), payment.groupName].filter(Boolean).join(" · ")} UZS
                  </option>
                ))}
              </select>
            )}
          </div>
        ) : (
          <div>
            <label style={labelStyle}>{t("studentPayments.actions.group", "Group")}</label>
            <div style={{ position: "relative" }}>
              <select
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
                style={{ ...inputStyle, appearance: "none", paddingRight: 36 }}
              >
                <option value="">{t("studentPayments.actions.allGroups", "All groups (overall balance)")}</option>
                {memberships.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}{m.courseName ? ` — ${m.courseName}` : ""}</option>
                ))}
              </select>
              <MdKeyboardArrowDown size={18} style={{
                position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)",
                color: "var(--color-text-muted)", pointerEvents: "none",
              }} />
            </div>
          </div>
        )}

        {!isReturn && (
          <div>
            <label style={labelStyle}>{t("addPayment.amount", "Amount")}</label>
            <input
              style={inputStyle}
              type="number"
              min={0}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
            />
            <div style={hintStyle}>
              {t("studentPayments.actions.writeOffHint", "Cancels part of the student's debt. No cash moves — the balance simply increases.")}
            </div>
          </div>
        )}

        {!isReturn && <div>
          <label style={labelStyle}>{t("addPayment.date", "Date")}</label>
          <DatePickerField value={date} onChange={setDate} />
        </div>}

        {!isReturn && <div>
          <label style={labelStyle}>
            {t("studentPayments.debt.reason", "Reason")}
          </label>
          <textarea
            style={{ ...inputStyle, minHeight: 80, resize: "vertical" }}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </div>}

        {error && <div style={{ fontSize: 13, color: "#d93f4f" }}>{error}</div>}

        <div>
          <button
            onClick={handleSubmit}
            disabled={isSaving || (isReturn && (isPaymentsFetching || isPaymentsError || returnablePayments.length === 0))}
            style={{
              background: "#e5484d", color: "#fff", border: "none", borderRadius: 20, padding: "11px 32px",
              fontSize: 14, fontWeight: 600, cursor: isSaving ? "default" : "pointer", opacity: isSaving ? 0.7 : 1,
            }}
          >
            {isSaving ? t("addWithdrawal.saving", "Saving...") : title}
          </button>
        </div>
      </div>
    </RightDrawer>
  );
};
