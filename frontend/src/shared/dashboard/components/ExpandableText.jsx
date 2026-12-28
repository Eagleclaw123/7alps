import { useState } from "react";

/** Shortens long text to `limit` characters with a toggle to read the rest. */
const ExpandableText = ({ text, limit = 60 }) => {
  const [expanded, setExpanded] = useState(false);

  if (!text) return "—";
  if (text.length <= limit) return text;

  return (
    <span className="whitespace-pre-line break-words">
      {expanded ? text : `${text.slice(0, limit)}…`}{" "}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="whitespace-nowrap text-xs font-medium text-[#047B22] hover:underline"
      >
        {expanded ? "Show less" : "Read more"}
      </button>
    </span>
  );
};

export default ExpandableText;
