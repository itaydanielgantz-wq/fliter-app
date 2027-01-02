"use client";

import { useState, useTransition } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Glass } from "@/components/Glass";
import { resetTenantCode } from "./tenant-code-actions";

/** For a tenant who forgot the code of the tenant link. Shown only while there is a code to reset. */
export function TenantCodeReset({ tenantId, name }: { tenantId: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <div className="btn-row" style={{ alignItems: "center" }}>
      <span>ל{name} כבר יש קוד כניסה.</span>
      <ConfirmButton
        className="btn btn-secondary"
        title="לאפס את קוד הכניסה?"
        text={`הקוד של ${name} יפסיק לעבוד. בכניסה הבאה לקישור, עם מספר הטלפון, נבחר קוד חדש.`}
        confirmLabel="כן, לאפס את הקוד"
        disabled={pending}
        onConfirm={() => startTransition(async () => setFailed(!(await resetTenantCode(tenantId)).ok))}
      >
        <Glass kind="soft" />
        איפוס קוד ל{name}
      </ConfirmButton>
      {failed && (
        <span className="field-error" role="alert">
          לא הצלחנו לאפס את הקוד. נסו שוב.
        </span>
      )}
    </div>
  );
}
