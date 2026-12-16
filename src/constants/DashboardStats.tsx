import {
  FiUsers, FiUserCheck, FiLayers, FiAlertTriangle,
  FiPlayCircle, FiDollarSign, FiUserMinus, FiUserX,
} from "react-icons/fi";

// Every card's number comes from GET /dashboard/stats (see statCounts in
// pages/Dashboard/dashboardStats.ts); this array only holds display metadata (label/route/icon).
//
// "debtors" opens /finance/debtors; "paid" opens Finance > All Payments, where Dashboard.tsx adds
// the current month's startDate/endDate. "leftActive" and "leftTrial" both open Settings > Student
// Left Group unfiltered: the backend has no field telling the two apart. "trial" opens Students;
// `filter` is kept for when trial status can be filtered there, but Students.tsx does not consume
// it yet.
export const STATS = [
  { key: "leads",      labelKey: "dashboard.stats.activeLeads",     route: "/leads",               icon: <FiUsers size={35} /> },
  { key: "students",   labelKey: "dashboard.stats.activeStudents",  route: "/students",             icon: <FiUserCheck size={35} /> },
  { key: "groups",     labelKey: "dashboard.stats.groups",          route: "/groups",               icon: <FiLayers size={35} /> },
  { key: "debtors",    labelKey: "dashboard.stats.debtors",         route: "/finance/debtors",      icon: <FiAlertTriangle size={35} /> },
  { key: "trial",      labelKey: "dashboard.stats.inTrialLesson",   route: "/students", filter: "trial",       icon: <FiPlayCircle size={35} /> },
  { key: "paid",       labelKey: "dashboard.stats.paidDuringMonth", route: "/finance/all-payments", icon: <FiDollarSign size={35} /> },
  { key: "leftActive", labelKey: "dashboard.stats.leftActiveGroup", route: "/settings/office/students-left-group", icon: <FiUserMinus size={35} /> },
  { key: "leftTrial",  labelKey: "dashboard.stats.leftAfterTrial",  route: "/settings/office/students-left-group", icon: <FiUserX size={40} /> },
];
