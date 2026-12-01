// The dashboard's one script: the buttons that copy the server's address (src/view/address.ts). Put inline into the
// pages that have one, and allowed by its hash alone in the Content-Security-Policy (scripts/embed.mjs). Without it the
// buttons stay hidden, and a click on an address selects all of it.
for (const button of document.querySelectorAll("button[data-copy]")) {
  button.hidden = false;
  button.addEventListener("click", async () => {
    const text = button.getAttribute("data-copy") || "";
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      // Over plain http to another computer browsers give no clipboard: copy through a selection, the old way.
      const area = document.createElement("textarea");
      area.value = text;
      area.readOnly = true;
      area.className = "visually-hidden";
      document.body.append(area);
      area.focus({ preventScroll: true });
      area.select();
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      }
      area.remove();
      button.focus({ preventScroll: true });
    }
    const status = button.nextElementSibling;
    if (status) status.textContent = copied ? "Copied" : "Select it and copy it";
    button.classList.toggle("copied", copied);
    setTimeout(() => {
      if (status) status.textContent = "";
      button.classList.remove("copied");
    }, 2500);
  });
}
