import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import ConfirmDialog from "./ConfirmDialog";

const setup = () => {
  const props = { onCancel: vi.fn(), onConfirm: vi.fn() };
  render(<ConfirmDialog command="22F190" ecuAddress="0x7E0" t={(key) => key} {...props} />);
  return props;
};

describe("ConfirmDialog", () => {
  it("shows the exact command and its ECU", () => {
    setup();
    expect(screen.getByRole("alertdialog", { name: "advanced.confirmDialog.title" })).toHaveTextContent("22F190 → 0x7E0");
  });

  it("starts on Cancel and closes with Escape without sending", () => {
    const { onCancel, onConfirm } = setup();
    expect(screen.getByText("advanced.confirmDialog.cancel")).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("sends only from the send button", () => {
    const { onConfirm } = setup();
    fireEvent.click(screen.getByText("advanced.send"));
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});
