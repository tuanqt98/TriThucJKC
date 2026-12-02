import { Authoring } from "../../components/authoring";
import { Suspense } from "react";
export default function Page() {
  return (
    <Suspense fallback={<p role="status">Đang tải biên soạn…</p>}>
      <Authoring />
    </Suspense>
  );
}
