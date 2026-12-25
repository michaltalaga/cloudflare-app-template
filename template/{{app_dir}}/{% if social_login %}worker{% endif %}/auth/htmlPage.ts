// The plain HTML the account screens share.

/** A plain page of the app's account screens, around the given body. */
export function htmlPage(title: string, body: string, status = 200): Response {
  return new Response(pageHtml(title, body), { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

function pageHtml(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <link rel="icon" href="data:," />
    <style>
      /* Liberation Sans looks the same in every Linux browser the tests run in; see .claude/rules/cloudflare.md. */
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        font-family: "Liberation Sans", Arial, sans-serif;
        background: #f5f4f0;
        color: #1f1e1b;
      }
      main { display: grid; gap: 0.75rem; justify-items: center; padding: 1rem; }
      /* A wide table scrolls sideways on a narrow screen instead of running off it. */
      .scroll { max-width: calc(100vw - 2rem); overflow-x: auto; }
      table { border-collapse: collapse; background: #fff; }
      th, td { padding: 0.4rem 0.8rem; border: 1px solid #d8d6cf; text-align: left; }
      /* Deleting an account is folded away, with its warning, until asked for. */
      details { max-width: 20rem; text-align: center; }
      summary { cursor: pointer; }
      details button { margin: 0 auto; }
      .button, button {
        display: block;
        box-sizing: border-box;
        min-width: 14rem;
        padding: 0.6rem 1rem;
        border: 1px solid #1f1e1b;
        border-radius: 0.4rem;
        background: #fff;
        color: inherit;
        font: inherit;
        text-align: center;
        text-decoration: none;
        cursor: pointer;
      }
    </style>
  </head>
  <body>
    <main>
      ${body}
    </main>
  </body>
</html>
`;
}

const HTML_ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text as HTML shows it, so a name can't add markup to the page. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}
