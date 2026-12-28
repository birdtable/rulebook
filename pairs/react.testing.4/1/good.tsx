import type { Meta, StoryObj } from "@storybook/react";
import { Basket } from "./basket.js";

export default { component: Basket } satisfies Meta<typeof Basket>;

export const Default: StoryObj<typeof Basket> = { args: { state: "Default" } };
export const Loading: StoryObj<typeof Basket> = { args: { state: "Loading" } };
export const Empty: StoryObj<typeof Basket> = { args: { state: "Empty" } };
export const Error: StoryObj<typeof Basket> = { args: { state: "Error" } };
export const NoPermission: StoryObj<typeof Basket> = { args: { state: "NoPermission" } };
export const Phone390: StoryObj<typeof Basket> = { args: { state: "Phone390" } };
export const Allowed: StoryObj<typeof Basket> = { args: { state: "Allowed" } };
export const Denied: StoryObj<typeof Basket> = { args: { state: "Denied" } };
export const CheckingAccess: StoryObj<typeof Basket> = { args: { state: "CheckingAccess" } };
export const Degraded: StoryObj<typeof Basket> = { args: { state: "Degraded" } };
