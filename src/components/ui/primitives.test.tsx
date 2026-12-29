// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Button } from "./button"
import { Input } from "./input"

afterEach(cleanup)

describe("form primitives", () => {
  it("forwards the input type and accessible state to the native field", () => {
    render(<Input aria-label="Command" type="number" aria-invalid="true" />)

    const input = screen.getByRole("spinbutton", { name: "Command" })
    expect(input.getAttribute("type")).toBe("number")
    expect(input.getAttribute("aria-invalid")).toBe("true")
  })

  it("does not invoke a disabled button", () => {
    const onClick = vi.fn()
    render(
      <Button disabled onClick={onClick}>
        Send
      </Button>,
    )

    const button = screen.getByRole("button", { name: "Send" })
    expect(button.matches(":disabled")).toBe(true)
    fireEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })
})
