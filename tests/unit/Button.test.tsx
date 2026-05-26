import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "@/components/ui/Button";

describe("<Button />", () => {
  it("renders its label", () => {
    render(<Button>Bring this home</Button>);
    expect(screen.getByRole("button", { name: "Bring this home" })).toBeInTheDocument();
  });

  it("defaults to type=button (avoids accidental form submits)", () => {
    render(<Button>Click</Button>);
    expect(screen.getByRole("button")).toHaveAttribute("type", "button");
  });

  it("is disabled and aria-busy when loading", () => {
    render(<Button isLoading>Saving</Button>);
    const btn = screen.getByRole("button", { name: "Saving" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
  });

  it("is disabled when disabled", () => {
    render(<Button disabled>Nope</Button>);
    expect(screen.getByRole("button")).toBeDisabled();
  });

  it("renders as a child anchor with asChild (no nested button)", () => {
    render(
      <Button asChild>
        <a href="/sell">Sell on haat</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Sell on haat" });
    expect(link).toHaveAttribute("href", "/sell");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("applies the indigo variant class for B2B", () => {
    render(<Button variant="primary-indigo">Submit RFQ</Button>);
    expect(screen.getByRole("button")).toHaveClass("bg-indigo");
  });
});
