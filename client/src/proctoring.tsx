import { useCallback, useEffect, useState } from "react";

export function ProctoringPage() {
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [tabSwitchCount, setTabSwitchCount] = useState(0);

  const fetchProctoring = useCallback(
    async (e: Event) => {
      console.log(e.type);
      if (document.visibilityState === "hidden") {
        setTabSwitchCount((prev) => prev + 1);
        setErrMsg("You have switched to another tab: " + tabSwitchCount);
      }
    },
    [tabSwitchCount]
  );

  useEffect(() => {
    window.addEventListener("visibilitychange", fetchProctoring);

    return () => {
      window.removeEventListener("visibilitychange", fetchProctoring);
    };
  }, [fetchProctoring]);

  return <div>some: {errMsg}</div>;
}
