import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { proposeExtraction, type ProposedField } from "./api";
import { BLANK_FIELD, withAddedFields } from "./blueprintForm";
import { ProposeFields, type ProposeFieldsProps } from "./ProposeFields";

vi.mock("./api", () => ({ proposeExtraction: vi.fn() }));

const proposed = (name: string): ProposedField => ({
  name,
  selector: `//${name}`,
  type: "scalar",
  export_type: "text",
  description: "",
  samples: [`${name} text`],
  pages_matched: 1,
});
const URL = "https://shop.test/1";
const onAdd = vi.fn<ProposeFieldsProps["onAdd"]>();
const show = (props: Partial<ProposeFieldsProps> = {}) =>
  render(<ProposeFields seedUrl={URL} provider="groq" model="m" onAdd={onAdd} {...props} />);
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("proposing extraction fields", () => {
  it("shows what each field found and adds the ones kept", async () => {
    vi.mocked(proposeExtraction).mockResolvedValue({
      fields: [proposed("title"), proposed("menu")],
      left_out: [{ name: "price", reason: "the selector found no text" }],
      pages: [URL],
      input_tokens: 1,
      output_tokens: 1,
    });
    show();
    fireEvent.click(button("Propose fields"));
    await screen.findByText("title text");
    expect(proposeExtraction).toHaveBeenCalledWith({ urls: [URL], provider: "groq", model: "m", wanted: "" });
    expect(screen.getByText(/price: the selector found no text/)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: /^menu/ }));
    fireEvent.click(button("Add 1 field"));
    expect(onAdd.mock.calls[0]?.[0].map((f) => [f.name, f.selector, f.fieldType])).toEqual([
      ["title", "//title", "scalar"],
    ]);
    expect(screen.queryByText("title text")).toBeNull();
  });

  it("says what failed and can be tried again", async () => {
    vi.mocked(proposeExtraction).mockRejectedValue(new Error("https://shop.test/1 answered with status 404."));
    show();
    fireEvent.click(button("Propose fields"));
    await screen.findByText(/answered with status 404/);
    expect(button("Propose fields").disabled).toBe(false);
  });

  it.each([
    [{ model: "" }, /Choose an LLM backend and model/],
    [{ seedUrl: undefined }, /Give the address of a page/],
    [{ seedUrl: "https://a https://b https://c https://d" }, /at most 3/],
  ])("explains what is missing: %o", (props, words) => {
    show(props);
    expect(button("Propose fields").disabled).toBe(true);
    expect(screen.getByText(words)).toBeTruthy();
  });
});

it("keeps names apart and drops blank fields when fields are added", () => {
  const mine = [{ ...BLANK_FIELD, name: "title", selector: "//h2" }, BLANK_FIELD];
  const added = [{ ...BLANK_FIELD, name: "title", selector: "//h1" }];
  expect(withAddedFields(mine, added).map((f) => f.name)).toEqual(["title", "title_2"]);
});
