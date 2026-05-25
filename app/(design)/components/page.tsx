"use client";

/**
 * /components — UI primitive showcase
 *
 * Interactive reference for every primitive built in P1.C016-C019. Client
 * Component because it exercises Dialog / Sheet / Toast / Pill state.
 * Internal route — noindex'd via the route segment (set in layout if needed);
 * here it's just a dev reference.
 */

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/Dialog";
import { FieldError, FieldHint } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Pill } from "@/components/ui/Pill";
import {
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/Sheet";
import { Textarea } from "@/components/ui/Textarea";
import { Toaster, toast } from "@/components/ui/Toaster";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-mist grid grid-cols-1 gap-4 border-b py-8 md:grid-cols-[200px_1fr]">
      <p className="text-label text-stone uppercase">{label}</p>
      <div className="flex flex-wrap items-center gap-4">{children}</div>
    </div>
  );
}

export default function ComponentsPage() {
  const [selectedPills, setSelectedPills] = useState<Set<string>>(new Set(["all"]));

  function togglePill(key: string) {
    setSelectedPills((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <main className="bg-bone text-ink min-h-screen">
      <Toaster />
      <div className="mx-auto max-w-[1080px] px-6 py-24 md:px-16">
        <header className="border-mist mb-12 border-b pb-12">
          <p className="font-serif text-h3 mb-4">
            <span className="text-madder">haat</span> / ui primitives
          </p>
          <h1 className="font-serif text-h1 leading-[1.1] tracking-[-1px]">
            Every building block, interactive.
          </h1>
          <p className="text-body-lg text-stone mt-6 max-w-prose">
            P1.C016–C019. Tab through to verify focus states; press Enter/Space on chips, dialog,
            sheet, and toast triggers.
          </p>
        </header>

        {/* Buttons */}
        <section>
          <h2 className="font-serif text-h2 mb-2">Buttons</h2>
          <Row label="variants">
            <Button variant="primary-ink">Bring this home</Button>
            <Button variant="primary-indigo">Submit RFQ</Button>
            <Button variant="secondary">View seller story</Button>
            <Button variant="ghost">Read more →</Button>
          </Row>
          <Row label="sizes">
            <Button size="sm">Small</Button>
            <Button size="md">Medium</Button>
            <Button size="lg">Large</Button>
          </Row>
          <Row label="states">
            <Button disabled>Disabled</Button>
            <Button isLoading>Loading</Button>
            <Button fullWidth>Full width</Button>
          </Row>
        </section>

        {/* Form fields */}
        <section className="mt-16">
          <h2 className="font-serif text-h2 mb-2">Form fields</h2>
          <Row label="boxed (seller/B2B)">
            <div className="w-full max-w-sm">
              <Label htmlFor="demo-boxed" required>
                Business name
              </Label>
              <Input id="demo-boxed" variant="boxed" placeholder="Jaipur Blue Pottery Co." />
              <FieldHint>As registered with GST.</FieldHint>
            </div>
          </Row>
          <Row label="underline (buyer)">
            <div className="w-full max-w-sm">
              <Label htmlFor="demo-underline">Email</Label>
              <Input
                id="demo-underline"
                variant="underline"
                type="email"
                placeholder="you@example.com"
              />
            </div>
          </Row>
          <Row label="error state">
            <div className="w-full max-w-sm">
              <Label htmlFor="demo-error">IFSC code</Label>
              <Input
                id="demo-error"
                variant="boxed"
                state="error"
                defaultValue="XX"
                aria-describedby="demo-error-msg"
              />
              <FieldError id="demo-error-msg" message="Enter a valid 11-character IFSC code." />
            </div>
          </Row>
          <Row label="success state">
            <div className="w-full max-w-sm">
              <Label htmlFor="demo-success">GST number</Label>
              <Input
                id="demo-success"
                variant="boxed"
                state="success"
                defaultValue="08AAACH7409R1ZZ"
              />
            </div>
          </Row>
          <Row label="textarea">
            <div className="w-full max-w-md">
              <Label htmlFor="demo-textarea">Describe your product</Label>
              <Textarea
                id="demo-textarea"
                placeholder="What it is, how it's made, what makes it special…"
              />
            </div>
          </Row>
        </section>

        {/* Badges */}
        <section className="mt-16">
          <h2 className="font-serif text-h2 mb-2">Badges</h2>
          <Row label="tones">
            <Badge tone="neutral">Draft</Badge>
            <Badge tone="ink">Published</Badge>
            <Badge tone="sage">Delivered</Badge>
            <Badge tone="amber">Pending</Badge>
            <Badge tone="brick">Refunded</Badge>
            <Badge tone="indigo">RFQ</Badge>
          </Row>
        </section>

        {/* Pills */}
        <section className="mt-16">
          <h2 className="font-serif text-h2 mb-2">Pills (filter chips)</h2>
          <Row label="interactive">
            <Pill selected={selectedPills.has("all")} count={312} onClick={() => togglePill("all")}>
              All
            </Pill>
            <Pill selected={selectedPills.has("gi")} count={42} onClick={() => togglePill("gi")}>
              GI Certified
            </Pill>
            <Pill
              selected={selectedPills.has("samples")}
              count={18}
              onClick={() => togglePill("samples")}
            >
              Has samples
            </Pill>
            <Pill selected={selectedPills.has("verified")} onClick={() => togglePill("verified")}>
              Verified sellers
            </Pill>
          </Row>
        </section>

        {/* Cards */}
        <section className="mt-16">
          <h2 className="font-serif text-h2 mb-2">Cards</h2>
          <div className="grid grid-cols-1 gap-6 py-8 md:grid-cols-2">
            <Card variant="paper">
              <CardHeader>
                <CardTitle>Paper card</CardTitle>
                <CardDescription>Lifts off the bone canvas.</CardDescription>
              </CardHeader>
              <CardBody>The default surface for content blocks, modals, list rows.</CardBody>
            </Card>
            <Card variant="tinted">
              <CardHeader>
                <CardTitle>Tinted card</CardTitle>
                <CardDescription>Quieter, secondary emphasis.</CardDescription>
              </CardHeader>
              <CardBody>bone-d fill for tier banners, helper cards, secondary info.</CardBody>
            </Card>
          </div>
        </section>

        {/* Overlays */}
        <section className="mt-16">
          <h2 className="font-serif text-h2 mb-2">Overlays & feedback</h2>
          <Row label="dialog">
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="secondary">Open dialog</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Confirm publish</DialogTitle>
                  <DialogDescription>
                    Your listing will go live on haat within 60 seconds.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="secondary">Not yet</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button variant="primary-ink">Publish to haat</Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </Row>
          <Row label="sheet (cart drawer)">
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="secondary">Open sheet</Button>
              </SheetTrigger>
              <SheetContent side="end">
                <SheetHeader>
                  <SheetTitle>Your cart</SheetTitle>
                </SheetHeader>
                <SheetBody>
                  <p className="text-body text-stone">
                    Cart contents render here. Slides from the end edge (right in LTR).
                  </p>
                </SheetBody>
                <SheetFooter>
                  <SheetClose asChild>
                    <Button variant="primary-ink" fullWidth>
                      Checkout · $84.00
                    </Button>
                  </SheetClose>
                </SheetFooter>
              </SheetContent>
            </Sheet>
          </Row>
          <Row label="toast">
            <Button
              variant="secondary"
              onClick={() => toast.success("Your listing is live on haat")}
            >
              Success toast
            </Button>
            <Button
              variant="secondary"
              onClick={() => toast.error("Your bank declined this payment.")}
            >
              Error toast
            </Button>
          </Row>
        </section>
      </div>
    </main>
  );
}
