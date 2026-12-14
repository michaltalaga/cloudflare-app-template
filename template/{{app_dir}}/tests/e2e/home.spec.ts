import { expect, test } from "./fixtures.ts";

test("the home page shows the app", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page).toHaveScreenshot("home.png");
});
