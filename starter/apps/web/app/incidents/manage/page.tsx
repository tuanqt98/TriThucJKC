import { IncidentManager } from "../../../components/incident-manager";
import { Suspense } from "react";
export default function Page() {
  return (
    <Suspense fallback={<p role="status">Đang tải hồ sơ sự cố…</p>}>
      <IncidentManager />
    </Suspense>
  );
}
