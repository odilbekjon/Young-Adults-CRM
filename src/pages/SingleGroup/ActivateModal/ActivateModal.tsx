// src/pages/groups/ActivateModal.tsx
// Has staff pick one date, no date pre-picked: the field starts empty and "Submit"
// stays disabled until they choose one. Two callers share it:
//  - unfreezing a FROZEN membership: the date is the day the freeze ends, sent as
//    `endDate` of POST /student-groups/{id}/unfreeze - and nothing else (no
//    paymentStartDate, see handleActivateConfirm in SingleGroup.tsx);
//  - returning an archived member to ACTIVE: the date is the day payment starts,
//    sent with the status in one PATCH /student-groups/{id} (handleRestoreConfirm).
// `description` lets each caller say which of the two the date is.
import { useEffect, useState } from "react";
import { Dialog, DialogTitle, DialogContent, DialogActions, Typography, IconButton, Button } from "@mui/material";
import { MdClose } from "react-icons/md";
import { useTranslation } from "react-i18next";
import { DatePickerField } from "../DatePickerField";
import { submitOnEnter } from "../../../utils/submitOnEnter";

export const ActivateModal = ({
  open, onClose, onConfirm, isSaving, description,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (date: string) => void;
  isSaving?: boolean;
  // Replaces the default text under the title (which talks about payment starting).
  description?: string;
}) => {
  const { t } = useTranslation();
  const [date, setDate] = useState("");

  // Every time the dialog opens the date is empty again.
  useEffect(() => {
    if (open) setDate("");
  }, [open]);

  const handleSubmit = () => {
    if (!date || isSaving) return;
    onConfirm(date);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      onKeyDown={submitOnEnter(handleSubmit, isSaving)}
      PaperProps={{ sx: { borderRadius: 3, width: 400, maxWidth: "95vw" } }}
    >
      <DialogTitle sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", pb: 1, pt: 2.5, px: 2.5 }}>
        <Typography fontWeight={600} fontSize={16} color="var(--color-text-primary)">
          {t("singleGroup.activateModal.title")}
        </Typography>
        <IconButton size="small" onClick={onClose} sx={{ color: "var(--color-text-muted)" }}>
          <MdClose size={18} />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ px: 2.5, pt: 1, pb: 2 }}>
        <Typography fontSize={13} color="var(--color-text-secondary)" mb={1.5}>
          {description ?? t("singleGroup.activateModal.description")}
        </Typography>
        <DatePickerField value={date} onChange={setDate} shortcuts />
      </DialogContent>

      <DialogActions sx={{ justifyContent: "center", pb: 3, px: 2.5 }}>
        <Button
          variant="contained"
          onClick={handleSubmit}
          disabled={!date || isSaving}
          sx={{
            borderRadius: 999,
            textTransform: "none",
            bgcolor: date ? "#7a8fa6" : "#c5cdd8",
            fontSize: 14,
            fontWeight: 600,
            px: 5,
            py: 1.2,
            minWidth: 140,
            boxShadow: "none",
            "&:hover": { bgcolor: date ? "#6b7f96" : "#c5cdd8", boxShadow: "none" },
          }}
        >
          {isSaving ? t("singleGroup.activateModal.saving") : t("singleGroup.activateModal.submit")}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ActivateModal;
