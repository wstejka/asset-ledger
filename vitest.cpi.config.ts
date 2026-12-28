import { defineConfig } from "vitest/config";
import config, { cpiTests } from "./vitest.config.ts";

export default defineConfig({ ...config, test: { ...config.test, include: cpiTests } });
