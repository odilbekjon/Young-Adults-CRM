// src/pages/groups/StudentHoverCard.tsx
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StudentCardData } from "../types";
import { BALANCE_STATUS_COLOR, classifyBalance } from "../../../utils";
import { GROUP_STATUS_STYLE } from "../StudentStatusDot";

export const StudentHoverCard = ({
  student,
  notes = [],
  anchorEl,
  onClose,
  onGoToProfile,
}: {
  student: StudentCardData | null;
  // The student's newest notes ("Add new note"), newest first - listed last on the card.
  notes?: { id: string; text: string; date: string }[];
  anchorEl: HTMLElement | null;
  onClose: () => void;
  onGoToProfile: () => void;
}) => {
  const { t } = useTranslation();
  const cardRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 300 });

  useEffect(() => {
    if (!anchorEl || !student) return;
    const rect = anchorEl.getBoundingClientRect();
    const cardWidth = Math.min(300, window.innerWidth - 24);
    let left = rect.right + 10;
    if (left + cardWidth > window.innerWidth - 12) left = rect.left - cardWidth - 10;
    // Clamp horizontally too — the flip-left branch above can still run off
    // the left edge on a narrow viewport.
    left = Math.max(12, Math.min(left, window.innerWidth - cardWidth - 12));

    // Clamp vertically too — anchoring to the hovered row's own top edge
    // (as before) pushes the card off the bottom of the screen for rows
    // near the end of a long list. cardRef isn't mounted yet on this first
    // measurement, so a conservative estimate of its full (frozen-student)
    // height is used for the clamp.
    // Re-measured when the notes arrive: they make the card taller.
    const estimatedCardHeight = cardRef.current?.offsetHeight ?? 440;
    const maxTop = window.innerHeight - estimatedCardHeight - 12;
    const top = Math.max(12, Math.min(rect.top, maxTop));

    setPos({ top, left, width: cardWidth });
  }, [anchorEl, student, notes.length]);

  useEffect(() => {
    if (!student) return;
    const handler = (e: MouseEvent) => {
      if (
        cardRef.current && !cardRef.current.contains(e.target as Node) &&
        anchorEl && !anchorEl.contains(e.target as Node)
      ) onClose();
    };
    document.addEventListener("mousemove", handler);
    return () => document.removeEventListener("mousemove", handler);
  }, [student, anchorEl, onClose]);

  if (!student || !anchorEl) return null;

  const balanceColor = BALANCE_STATUS_COLOR[classifyBalance(student.balance)];
  const isDebtor = student.balance !== undefined && classifyBalance(student.balance) === "debtor";
  // Real account status (ACTIVE/INACTIVE/FROZEN/DEBTOR) once GET
  // /students/{id} resolves — a DEBTOR is still "active" (matches the
  // reference design: a debtor gets a separate red Debtor badge, not a
  // distinct status). It decides the balance box below. Falls back to the group's
  // own `active` boolean during the brief pre-fetch window before real
  // status is known.
  const realStatus = student.status;
  const isFrozenStatus = realStatus ? realStatus === "FROZEN" : !student.active;
  const isInactiveStatus = realStatus === "INACTIVE";
  const showStatusBox = isFrozenStatus || isInactiveStatus;
  // The student's status in THIS group (trial lesson / active / frozen /
  // archived), unlike the account status above — shown as the coloured chip
  // under the name, in the same colours as the name in the roster.
  const groupStatusStyle = student.groupStatus ? GROUP_STATUS_STYLE[student.groupStatus] : undefined;

  return (
    <div
      ref={cardRef}
      style={{
        position: "fixed",
        top: pos.top, left: pos.left,
        zIndex: 9999,
        width: pos.width,
        background: "var(--color-surface)",
        border: "1px solid var(--color-border)",
        borderRadius: 12,
        boxShadow: "0 8px 32px rgba(0,0,0,0.13)",
        padding: "16px 20px 12px",
        animation: "fadeInCard 0.15s ease",
        pointerEvents: "auto",
      }}
    >
      <style>{`
        @keyframes fadeInCard {
          from { opacity: 0; transform: translateX(6px); }
          to   { opacity: 1; transform: translateX(0); }
        }
      `}</style>

      <div style={{ marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: "var(--color-text-primary)" }}>{student.name}</span>
          <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>(id:{student.id})</span>
        </div>
        {groupStatusStyle && (
          <span style={{
            display: "inline-block", marginTop: 6, marginRight: 6,
            background: groupStatusStyle.background, color: groupStatusStyle.color,
            fontSize: 11, fontWeight: 600, borderRadius: 20, padding: "3px 10px",
          }}>
            {t(groupStatusStyle.labelKey)}
          </span>
        )}
        {isDebtor && (
          <span style={{
            display: "inline-block", marginTop: 6,
            background: BALANCE_STATUS_COLOR.debtor, color: "#fff",
            fontSize: 11, fontWeight: 600, borderRadius: 20, padding: "3px 10px",
          }}>
            {t("singleGroup.studentHoverCard.debtor")}
          </span>
        )}
        {student.groupStatus === "FROZEN" && student.frozenAt && (
          <div style={{ fontSize: 11, color: "var(--color-text-muted)", marginTop: 6 }}>
            {t("singleGroup.studentHoverCard.frozenAt")}: {student.frozenAt}
          </div>
        )}
      </div>

      {showStatusBox && (
        <>
          <div style={{
            // A debtor looks like any other student here — the red dot beside
            // the name in the roster is the only marker.
            background: isDebtor ? "var(--color-surface)" : "var(--color-success-surface)",
            border: `1px solid ${isDebtor ? "var(--color-border)" : "var(--color-success-border)"}`,
            borderRadius: 10,
            padding: "12px 14px",
            marginBottom: 12,
          }}>
            <div style={{ fontSize: 11, color: "var(--color-text-muted)", marginBottom: 6, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.4 }}>
              {isDebtor ? t("singleGroup.studentHoverCard.debt") : t("singleGroup.studentHoverCard.balance")}
            </div>
            <div style={{
              fontSize: 18, fontWeight: 700,
              color: balanceColor,
            }}>
              {student.balance !== undefined
                ? `${student.balance > 0 ? "+" : ""}${student.balance.toLocaleString()} UZS`
                : "—"}
            </div>
          </div>

        </>
      )}

      <hr style={{ border: "none", borderTop: "1px solid var(--color-border-subtle)", margin: "0 0 10px" }} />

      <div style={{ marginBottom: 10 }}>
        <div style={{ fontSize: 11, color: "var(--color-text-muted)", marginBottom: 2 }}>{t("singleGroup.studentHoverCard.phone")}</div>
        <div style={{ fontSize: 13, color: "var(--color-text-primary)", fontWeight: 500 }}>{student.phone}</div>
      </div>

      <hr style={{ border: "none", borderTop: "1px solid var(--color-border-subtle)", margin: "0 0 10px" }} />

      {!showStatusBox && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 11, color: "var(--color-text-muted)", marginBottom: 4 }}>{t("singleGroup.studentHoverCard.balance")}</div>
          {student.balance !== undefined ? (
            <span style={{
              display: "inline-block",
              background: student.balance === 0 ? "#6b7280" : balanceColor,
              color: "#fff", fontSize: 12, fontWeight: 600,
              borderRadius: 20, padding: "3px 10px",
            }}>
              {student.balance > 0 ? "+" : ""}
              {student.balance.toLocaleString("ru-RU")} UZS
            </span>
          ) : (
            <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>—</span>
          )}
        </div>
      )}

      <hr style={{ border: "none", borderTop: "1px solid var(--color-border-subtle)", margin: "0 0 10px" }} />

      {([
        ["addedAt", student.addedAt],
        ["joinedAt", student.joinedAt],
        ["activatedAt", student.activatedAt],
      ] as const).map(([key, value]) =>
        value ? (
          <div key={key}>
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 11, color: "var(--color-text-muted)", marginBottom: 2 }}>{t(`singleGroup.studentHoverCard.${key}`)}</div>
              <div style={{ fontSize: 13, color: "var(--color-text-primary)" }}>{value}</div>
            </div>
            <hr style={{ border: "none", borderTop: "1px solid var(--color-border-subtle)", margin: "0 0 10px" }} />
          </div>
        ) : null
      )}

      {(student.note || notes.length > 0) && (
        <>
          <hr style={{ border: "none", borderTop: "1px solid var(--color-border-subtle)", margin: "0 0 10px" }} />
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11, color: "var(--color-text-muted)", marginBottom: 2 }}>{t("singleGroup.studentHoverCard.note")}</div>
            {student.note && (
              <div style={{ fontSize: 13, color: "var(--color-text-primary)", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{student.note}</div>
            )}
            {notes.map((n) => (
              <div key={n.id} style={{ marginTop: 4 }}>
                <div style={{ fontSize: 13, color: "var(--color-text-primary)", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{n.text}</div>
                {n.date && <div style={{ fontSize: 11, color: "var(--color-text-muted)" }}>{n.date}</div>}
              </div>
            ))}
          </div>
        </>
      )}

      <hr style={{ border: "none", borderTop: "1px solid var(--color-border-subtle)", margin: "0 0 10px" }} />

      <div style={{ textAlign: "right" }}>
        <span
          style={{ fontSize: 13, color: "#185FA5", cursor: "pointer", fontWeight: 600 }}
          onClick={onGoToProfile}
          onMouseEnter={(e) => (e.currentTarget.style.textDecoration = "underline")}
          onMouseLeave={(e) => (e.currentTarget.style.textDecoration = "none")}
        >
          {t("singleGroup.studentHoverCard.goToProfile")}
        </span>
      </div>
    </div>
  );
};

export default StudentHoverCard;