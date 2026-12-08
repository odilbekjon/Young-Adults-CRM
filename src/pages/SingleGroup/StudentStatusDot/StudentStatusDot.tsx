import { Box } from "@mui/material";
import { classifyBalance } from "../../../utils/balance";

// Roster status marker shared by the student list and the Attendance table:
// red for a debtor, green for an active member. Frozen and archived students
// get an empty slot of the same size so names stay aligned across rows.
//
// Staff pass the signed `balance` (negative = debtor). A TEACHER session is never
// handed the amount, only whether the student owes (`debtor`), so that flag, when
// given, decides on its own — `balance` is then ignored.
export const StudentStatusDot = ({
  active,
  archived,
  balance,
  debtor,
}: {
  active: boolean;
  archived?: boolean;
  balance?: number;
  debtor?: boolean;
}) => {
  // A balance that rounds to 0 sums is settled - a backend fraction (-0.3) is no debt.
  const isDebtor = !archived && (debtor ?? classifyBalance(balance) === "debtor");
  const hasDot = !archived && (active || isDebtor);
  return (
    <Box
      sx={{
        width: 8,
        height: 8,
        borderRadius: "50%",
        flexShrink: 0,
        bgcolor: hasDot ? (isDebtor ? "#e53935" : "#43a047") : "transparent",
      }}
    />
  );
};
