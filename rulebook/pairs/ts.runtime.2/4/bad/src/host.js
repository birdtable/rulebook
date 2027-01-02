import domain from "domain";
import sys from "sys";

export const run = () => [domain.create(), sys.inspect({})];
