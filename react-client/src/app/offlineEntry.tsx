import { createRoot } from "react-dom/client";
import OfflineSimulation from "../features/simulation/pages/OfflineSimulation";
import { OFFLINE_DATA_ID, unpackData } from "../features/simulation/model/offlineData";
import "../styles/offline.css";

/** The page of an exported simulation; vite.config.ts packs it into one script and one style sheet. */
const root = document.getElementById("root")!;
unpackData(document.getElementById(OFFLINE_DATA_ID)!.textContent).then(data => {
  document.title = data.simulation.description.slice(0, 80) || "PhysLive";
  createRoot(root).render(<OfflineSimulation data={data} />);
}).catch((cause: unknown) => {
  console.error(cause);
  root.textContent = "Không mở được mô phỏng này. Hãy dùng bản mới của Chrome, Edge, Firefox hoặc Safari, hoặc xuất lại tệp.";
});
