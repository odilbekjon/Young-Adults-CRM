import { useEffect, useMemo } from "react";
import { shallowEqual, useDispatch, useSelector } from "react-redux";
import { coursesApi } from "../app/api/coursesApi";
import type { Course, CoursesResponse } from "../app/api/coursesApi/types";
import type { AppDispatch, RootState } from "../app/store";
import { useAccessibleBranches } from "./useAccessibleBranches";
import { useAuth } from "./useAuth";

const allCourses = coursesApi.endpoints.allCourses;

// The courses of every branch the account can work in, for a screen that must find a course by id
// wherever it sits or offer another branch's courses, whatever the header says.
//
// It reads each branch with GET /courses?branchId=X and x-branch-id: X (the request every role may
// make for its own branch) and puts the answers together. It never asks for "x-branch-id: all",
// which only an account that sees every branch can rely on. A CEO's branches are all the active
// ones.
//
// Answers come from the shared RTK Query cache, so edits made elsewhere show here at once.
export const useEveryBranchCourses = ({ skip = false }: { skip?: boolean } = {}): {
  data: { data: Course[] } | undefined;
  courses: Course[];
  isLoading: boolean;
  isError: boolean;
} => {
  const dispatch = useDispatch<AppDispatch>();
  const { branches, isLoading: branchesLoading } = useAccessibleBranches();
  // Until /auth/me has answered nobody knows which branches the account has.
  const { isMeLoading } = useAuth();
  const branchIds = useMemo(() => branches.map((b) => b.id), [branches]);
  const idsKey = branchIds.join(",");

  useEffect(() => {
    if (skip || branchIds.length === 0) return;
    const subscriptions = branchIds.map((branchId) => dispatch(allCourses.initiate({ branchId })));
    return () => subscriptions.forEach((subscription) => subscription.unsubscribe());
    // branchIds is rebuilt on every render of its source; its content is idsKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, skip, idsKey]);

  // The stored answers themselves (stable references while nothing changes), and
  // the request statuses as one string.
  const answers = useSelector(
    (state: RootState): (CoursesResponse | undefined)[] =>
      branchIds.map((branchId) => allCourses.select({ branchId })(state).data),
    shallowEqual,
  );
  const statuses = useSelector((state: RootState): string =>
    branchIds.map((branchId) => allCourses.select({ branchId })(state).status).join(","),
  );

  const courses = useMemo(() => {
    const byId = new Map<string, Course>();
    for (const answer of answers) for (const course of answer?.data ?? []) byId.set(course.id, course);
    return [...byId.values()];
  }, [answers]);

  if (skip) return { data: undefined, courses: [], isLoading: false, isError: false };

  const states = statuses ? statuses.split(",") : [];
  const hasAnswer = answers.some((answer) => answer !== undefined);
  // Still on its way: the branches themselves, or a branch whose list has not
  // arrived yet (not asked for yet - the effect above has not run - or in flight).
  // A list that is being refreshed behind data already shown does not count, so
  // an archive/restore never flips a page back to a spinner.
  const isLoading =
    isMeLoading ||
    branchesLoading ||
    answers.some((answer, i) => answer === undefined && (states[i] === "uninitialized" || states[i] === "pending"));
  const isError = !hasAnswer && !isLoading && states.length > 0 && states.every((state) => state === "rejected");

  return { data: hasAnswer ? { data: courses } : undefined, courses, isLoading, isError };
};
