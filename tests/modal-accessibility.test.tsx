import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Modal } from "~/components/ui/Modal";

function ModalHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open dialog</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Confirm" description="Review this action">
        <button>First action</button>
        <button>Last action</button>
      </Modal>
    </>
  );
}

describe("Modal keyboard accessibility", () => {
  it("moves focus into the dialog, traps Tab, and restores focus after Escape", () => {
    render(<ModalHarness />);
    const opener = screen.getByRole("button", { name: "Open dialog" });
    opener.focus();
    fireEvent.click(opener);

    const closeButton = screen.getByRole("button", { name: "Pencereyi kapat" });
    const lastAction = screen.getByRole("button", { name: "Last action" });
    expect(document.activeElement).toBe(closeButton);
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription("Review this action");

    lastAction.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(closeButton);

    closeButton.focus();
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(lastAction);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(opener);
  });
});
