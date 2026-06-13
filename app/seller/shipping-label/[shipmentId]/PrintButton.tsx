"use client";

import { Printer } from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";

/** Print trigger for the shipping label. Client island so the server
 *  page stays static + ownership-gated. */
export function PrintButton() {
  return (
    <Button type="button" size="sm" onClick={() => window.print()}>
      <Printer size={16} weight="regular" />
      Print label
    </Button>
  );
}
