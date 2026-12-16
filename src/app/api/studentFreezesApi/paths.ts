// /api/v1/student-freezes is the freeze-records CRUD used by Settings > Student Freezes. It is
// separate from groupsApi's freezeStudentGroup/unfreezeStudentGroup (POST
// /student-groups/{id}/freeze|unfreeze), which the Freeze/Unfreeze quick actions use.
export enum PATHS {
  STUDENT_FREEZES = "student-freezes",
}
