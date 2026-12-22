// Priority: 0.1
function showToast(message) {
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  document.getElementById("toast-container").append(toast);
  setTimeout(() => toast.remove(), 3500);
}

// No mail service: the form prepares the message in the visitor's own email app.
document.getElementById("contact-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const body = `${f.get("message")}\n\n${f.get("name")}`;
  location.href = `mailto:chater.mrezgui2002@gmail.com?subject=${encodeURIComponent(f.get("subject"))}&body=${encodeURIComponent(body)}`;
  showToast("Opening your email app. Nothing happened? Copy my address instead.");
});

document.querySelectorAll("[data-copy]").forEach((b) =>
  b.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(b.dataset.copy);
      showToast("Email address copied.");
    } catch {
      showToast(b.dataset.copy);
    }
  })
);
