import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function formatErixReply(answer: string | null): string {
  return (answer ?? "").replace(
    /\b(\d{4}-\d{2}-\d{2})[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?\b/g,
    "$1",
  );
}

export function ErixReply({ answer }: { answer: string | null }) {
  return (
    <div className="ai-answer-text">
      <Markdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        disallowedElements={["a", "img", "input"]}
        unwrapDisallowed
        components={{
          h1: ({ children }) => <h2>{children}</h2>,
          table: ({ children }) => (
            <div className="ai-reply-table">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {formatErixReply(answer)}
      </Markdown>
    </div>
  );
}
