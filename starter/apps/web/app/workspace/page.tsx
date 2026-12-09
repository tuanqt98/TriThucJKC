import { Authoring } from "../../components/authoring";
import { Suspense } from "react";
import { AuthoringLoading } from "../../components/authoring-loading";
export default function Page() {
  return (
    <Suspense fallback={<AuthoringLoading />}>
      <Authoring />
    </Suspense>
  );
}
