package com.acme.sfqa.pages;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.openqa.selenium.By;
import org.openqa.selenium.SearchContext;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;

/**
 * Base page object for Salesforce Lightning (Selenium 4, Java 17+).
 * Rules: explicit waits only (implicit wait = 0), no Thread.sleep, no cached WebElements across re-renders,
 * no auto-generated IDs. Keep locator strategy here so a Salesforce release means one fix.
 */
public class LightningBasePage {
  protected static final By MODAL = By.cssSelector("[role='dialog']");
  private static final By SPINNERS = By.cssSelector("lightning-spinner, .slds-spinner_container");

  protected final WebDriver driver;
  protected final WebDriverWait wait;
  protected final String instanceUrl;

  public LightningBasePage(WebDriver driver) {
    this.driver = driver;
    this.wait = new WebDriverWait(driver, Duration.ofSeconds(20));
    this.instanceUrl = requiredEnv("SF_INSTANCE_URL");
  }

  /** Session login via frontdoor.jsp. The token comes from the sf CLI / CI secret; never log the URL. */
  public void loginViaFrontdoor(String accessToken) {
    String ret = URLEncoder.encode("/lightning/page/home", StandardCharsets.UTF_8);
    driver.get(instanceUrl + "/secur/frontdoor.jsp?sid=" + accessToken + "&retURL=" + ret);
    // Lightning-only element; label may differ by language: confirm in your org.
    new WebDriverWait(driver, Duration.ofSeconds(60))
        .until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("button[title='App Launcher'], [aria-label*='App Launcher']")));
  }

  /** Navigate by URL and wait until spinners are gone. */
  public void go(String path) {
    driver.get(instanceUrl + path);
    waitForSpinnersGone();
  }

  protected WebElement visible(By by) {
    return wait.until(ExpectedConditions.visibilityOfElementLocated(by));
  }

  protected WebElement clickable(By by) {
    return wait.until(ExpectedConditions.elementToBeClickable(by));
  }

  public void waitForSpinnersGone() {
    wait.until(d -> d.findElements(SPINNERS).stream().noneMatch(WebElement::isDisplayed));
  }

  protected WebElement modal() {
    return visible(MODAL);
  }

  /** Input for a field label inside a container (relative XPath on visible label text; never generated IDs). */
  protected WebElement fieldInput(SearchContext scope, String label) {
    return wait.until(d -> {
      List<WebElement> found = scope.findElements(By.xpath(
          ".//label[normalize-space()='" + label + "' or normalize-space(.//text())='" + label + "']"
              + "/following::*[self::input or self::textarea][1]"));
      return found.isEmpty() ? null : found.get(0);
    });
  }

  /** lightning-combobox: click the combobox, wait for the option, select it. */
  protected void setCombobox(SearchContext scope, String label, String value) {
    WebElement box = wait.until(d -> {
      List<WebElement> b = scope.findElements(By.cssSelector("button[role='combobox'][aria-label='" + label + "']"));
      if (b.isEmpty()) b = scope.findElements(By.xpath(".//label[normalize-space()='" + label + "']/following::button[@role='combobox'][1]"));
      return b.isEmpty() ? null : b.get(0);
    });
    box.click();
    // Scope options to this combobox's own listbox (aria-controls is read live, never hardcoded).
    String listboxId = box.getAttribute("aria-controls");
    String scopeXpath = listboxId != null ? "//*[@id='" + listboxId + "']" : "";
    clickable(By.xpath(scopeXpath + "//*[@role='option'][.//*[normalize-space()='" + value + "'] or normalize-space()='" + value + "']")).click();
  }

  /** Lookup: type a unique search term, wait for the matching option, click it (never press Enter blindly). */
  protected void selectLookup(SearchContext scope, String label, String recordName) {
    WebElement search = fieldInput(scope, label);
    search.clear();
    search.sendKeys(recordName);
    clickable(By.xpath("//*[@role='option'][contains(normalize-space(.), '" + recordName + "')]")).click();
  }

  /** Element through a chain of shadow hosts; each step is CSS (XPath is unsupported inside shadow roots). */
  protected WebElement inShadow(String... cssChain) {
    return wait.until(d -> {
      SearchContext ctx = d;
      for (int i = 0; i < cssChain.length - 1; i++) {
        List<WebElement> hosts = ctx.findElements(By.cssSelector(cssChain[i]));
        if (hosts.isEmpty()) return null;
        ctx = hosts.get(0).getShadowRoot();
      }
      List<WebElement> found = ctx.findElements(By.cssSelector(cssChain[cssChain.length - 1]));
      return found.isEmpty() ? null : found.get(0);
    });
  }

  /** Toast check on a stable fragment; exact wording varies by release and language. */
  public void expectToastContaining(String fragment) {
    visible(By.xpath("//*[contains(normalize-space(.), '" + fragment + "')][ancestor-or-self::*[contains(@class,'toast')]]"));
  }

  public String recordIdFromUrl() {
    Matcher m = Pattern.compile("/lightning/r/[^/]+/([a-zA-Z0-9]{15,18})/").matcher(driver.getCurrentUrl());
    if (!m.find()) throw new IllegalStateException("Not on a record page: " + driver.getCurrentUrl());
    return m.group(1);
  }

  protected static String requiredEnv(String name) {
    String v = System.getenv(name);
    if (v == null || v.isBlank()) throw new IllegalStateException("Missing env var " + name + " (see README for test setup)");
    return v;
  }
}
