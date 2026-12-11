import { RecDot } from "@/components/broadcast";

/** Loading: "Stand by", with the recording dot. */
export function Loading({ message = "Stand by" }: { message?: string }) {
  return (
    <div className="standby" role="status">
      <RecDot />
      {message}
    </div>
  );
}
