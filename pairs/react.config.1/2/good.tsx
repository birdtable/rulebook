import { env } from "../env";

export const Banner = () => <p>{env.stage}</p>;
