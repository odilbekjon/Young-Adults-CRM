import { useEffect, useRef } from "react";

// A saved filter that names a branch-specific thing (a course) must not outlive it. It is dropped
// when the header's branch changes, or when the loaded `options` no longer contain it. `options` is
// undefined while loading; nothing is judged then.
export const useDropStaleFilter = ({
  value,
  options,
  branchKey,
  onStale,
}: {
  value: string;
  options: readonly string[] | undefined;
  branchKey: string | null;
  onStale: () => void;
}) => {
  const previousBranch = useRef(branchKey);
  useEffect(() => {
    if (previousBranch.current === branchKey) return;
    previousBranch.current = branchKey;
    if (value) onStale();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchKey]);

  useEffect(() => {
    if (value && options && !options.includes(value)) onStale();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, options]);
};
