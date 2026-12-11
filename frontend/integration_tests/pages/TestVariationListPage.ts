import { BasePage } from "./BasePage";

export class TestVariationListPage extends BasePage {
  cards = this.page.locator(".MuiCard-root");

  // opens the transfer of baselines between branches (083)
  transferButton = this.page.getByTestId("transferButton");

  // by the image title: one variation's name can be part of another's
  getCard(name: string) {
    return this.cards.filter({
      has: this.page.locator(`img[title="${name}"]`),
    });
  }

  deleteBtn(name: string) {
    return this.getCard(name).getByTestId("baselineDelete");
  }
}
