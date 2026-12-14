import { notFound } from "next/navigation";
import Preview from "./Preview";

// Development-only gallery of components/ui, to compare with
// design/screens/foundations.png and the session screens. 404 in production.
export default function ComponentsPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Preview />;
}
