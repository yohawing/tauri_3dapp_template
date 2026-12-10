import { useCallback, useEffect, useState } from "react";
import { runSizeAudit, type SizeAuditReport } from "../sizeAudit";
import "./SizeAuditStory.css";

/**
 * Live size audit of the whole catalog page: one row per component class with
 * its rendered heights against the height scale. Off-scale and inconsistent
 * groups are listed first.
 */
export function SizeAuditStory() {
  const [report, setReport] = useState<SizeAuditReport | null>(null);
  const [copied, setCopied] = useState(false);

  const run = useCallback(() => {
    setReport(runSizeAudit(document));
    setCopied(false);
  }, []);

  useEffect(() => {
    // After the other stories have laid out (fonts and lazy panels included).
    const timer = window.setTimeout(run, 500);
    return () => window.clearTimeout(timer);
  }, [run]);

  const copy = () => {
    if (!report) return;
    void navigator.clipboard?.writeText(JSON.stringify(report, null, 2)).then(() => setCopied(true));
  };

  const groups = report
    ? [...report.groups].sort((a, b) => Number(b.flags.length > 0) - Number(a.flags.length > 0))
    : [];

  return (
    <div className="size-audit">
      <div className="size-audit__bar">
        <button type="button" className="size-audit__button" onClick={run}>Re-run</button>
        <button type="button" className="size-audit__button" onClick={copy} disabled={!report}>
          {copied ? "Copied" : "Copy JSON"}
        </button>
        {report && (
          <span className="size-audit__summary">
            {report.groups.length} groups · {report.offScale.length} off-scale · {report.inconsistent.length} inconsistent
            {" · scale "}
            {report.scale.map((step) => `${step.token.replace("--", "")} ${step.px}`).join(", ")}
          </span>
        )}
      </div>
      <table className="size-audit__table">
        <thead>
          <tr><th>Group</th><th>Count</th><th>Heights (px)</th><th>Tokens</th><th>Flags</th></tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <tr key={group.group} data-flagged={group.flags.length > 0 || undefined}>
              <td>{group.group}</td>
              <td>{group.count}</td>
              <td>{group.heights.join(" / ")}</td>
              <td>{group.tokens.map((token) => token ?? "—").join(" / ")}</td>
              <td>{group.flags.join(", ") || (group.exempt ? `exempt: ${group.exempt}` : "ok")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
