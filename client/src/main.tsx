import { startPublicAnalytics } from "./lib/public-analytics";
import { createRoot, hydrateRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

startPublicAnalytics();
const root = document.getElementById("root")!;
if (root.hasAttribute("data-prerendered")) {
  hydrateRoot(root, <App />);
} else {
  createRoot(root).render(<App />);
}
