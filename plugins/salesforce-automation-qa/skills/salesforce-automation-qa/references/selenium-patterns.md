# Selenium (Java) Patterns for Lightning

Starter file: `assets/selenium/LightningBasePage.java`. These examples assume Selenium 4, JUnit 5 (TestNG works the same
way), and Java 17+.

## Contents
1. [Project layout](#1-project-layout)
2. [Driver setup](#2-driver-setup)
3. [Explicit waits, never sleeps](#3-explicit-waits-never-sleeps)
4. [Locators in Java](#4-locators-in-java)
5. [Shadow DOM helper](#5-shadow-dom-helper)
6. [Page objects](#6-page-objects)
7. [Navigation, login, and data](#7-navigation-login-and-data)
8. [A complete test](#8-a-complete-test)

---

## 1. Project layout

```
src/test/java/com/acme/sfqa/
  pages/LightningBasePage.java    # waits, spinner, toast, field helpers, shadow helper
  pages/RecordPage.java
  pages/OpportunityPage.java
  support/DriverFactory.java
  support/SalesforceApi.java      # REST client (java.net.http) for setup/cleanup
  support/Session.java            # instance URL + access token from env / sf CLI
  tests/OpportunityTest.java
```

## 2. Driver setup

```java
ChromeOptions options = new ChromeOptions();
options.addArguments("--window-size=1600,1000");          // headless Chrome defaults to 800x600 -> different Lightning layout
if (System.getenv("CI") != null) options.addArguments("--headless=new");
WebDriver driver = new ChromeDriver(options);              // Selenium Manager resolves the driver binary
driver.manage().timeouts().implicitlyWait(Duration.ZERO);  // don't mix implicit + explicit waits
```

**Don't mix implicit and explicit waits.** Combined, they produce unpredictable timeouts. Use explicit waits only.

## 3. Explicit waits, never sleeps

```java
protected final WebDriverWait wait = new WebDriverWait(driver, Duration.ofSeconds(20));

protected WebElement visible(By by) { return wait.until(ExpectedConditions.visibilityOfElementLocated(by)); }
protected WebElement clickable(By by) { return wait.until(ExpectedConditions.elementToBeClickable(by)); }

protected void waitForSpinnersGone() {
  wait.until(d -> d.findElements(By.cssSelector("lightning-spinner, .slds-spinner_container"))
                   .stream().noneMatch(WebElement::isDisplayed));
}
```

| Instead of | Do |
|---|---|
| `Thread.sleep(5000)` after save | Wait for the modal to disappear and the URL to match `/lightning/r/Opportunity/\w{15,18}/view` |
| Retry loops catching `NoSuchElementException` | `wait.until(...)` with a precise condition |
| Catching `StaleElementReferenceException` everywhere | Re-locate inside the wait (`ExpectedConditions.refreshed(...)`), or return `By` from page objects instead of cached `WebElement`s |
| `ElementClickInterceptedException` → JS click | Wait for the blocker (spinner/toast/modal) to go away, then click normally |

Lightning re-renders components. **Don't cache `WebElement` fields** (no PageFactory `@FindBy` proxies held across
renders). Keep `By` locators and find elements when you need them.

## 4. Locators in Java

Selenium has no `getByRole`. Approximate the same priority:

| Priority | Java |
|---|---|
| Role + name | `By.cssSelector("button[title='Save']")` or relative XPath on accessible text: `By.xpath("//button[normalize-space()='Save']")`, scoped to a container |
| Label | `By.xpath("//label[normalize-space()='Opportunity Name']/following::input[1]")` (relative, short), or a helper that reads the label's `for` attribute and finds `By.id(forValue)` at runtime. The ID is read live, never hardcoded |
| `aria-label` | `By.cssSelector("[aria-label='Search Accounts...']")` |
| `data-*` | `By.cssSelector("[data-id='submit-claim']")` |
| Stable tag | `By.cssSelector("lightning-datatable")` scoped to a container |

Short, relative XPath based on visible text or labels is acceptable. Long absolute XPath and generated IDs are not.
XPath can't see inside native shadow roots (section 5).

**Scope first**: find the modal (`By.cssSelector("section[role='dialog']")`, or `[role='dialog']` in general), then search
within it using `modal.findElement(...)`.

## 5. Shadow DOM helper

```java
/** Finds an element through a chain of shadow hosts; each step is a CSS selector (XPath unsupported in shadow roots). */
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
// usage: inShadow("c-claim-form", "lightning-button[data-id='submit'] button").click();
```

Standard Lightning components may or may not need shadow traversal, depending on whether the page uses synthetic or
native shadow for that component. That can change between releases. Keep all shadow handling inside this helper,
so a release change means one fix.

## 6. Page objects

```java
public class RecordPage extends LightningBasePage {
  private final String objectApiName;
  public RecordPage(WebDriver driver, String objectApiName) { super(driver); this.objectApiName = objectApiName; }

  public RecordPage openNew() {
    go("/lightning/o/" + objectApiName + "/new");
    visible(MODAL);
    return this;
  }

  public RecordPage fillText(String label, String value) {
    WebElement input = fieldInput(modal(), label);
    input.clear(); input.sendKeys(value);
    return this;
  }

  public String save() {
    modal().findElement(By.xpath(".//button[normalize-space()='Save']")).click();
    wait.until(ExpectedConditions.invisibilityOfElementLocated(MODAL));
    wait.until(ExpectedConditions.urlMatches("/lightning/r/" + objectApiName + "/\\w{15,18}/view"));
    return recordIdFromUrl();
  }
}
```

Fluent methods returning `this` keep tests readable. Assertions (AssertJ or JUnit) stay in the test class.

Make `save()` **fail fast**: wait for *either* the modal to close *or* an error message to appear in the modal
(`wait.until(d -> modalGone(d) || errorShown(d))`), and throw with the error text if one shows. Otherwise a validation
error looks like a 20-second timeout. If the save started from a related list or quick action, Lightning may not
navigate to the new record. Find it via the API by its unique name instead of waiting for the URL.

Scope picklist options to the combobox's own listbox (read `aria-controls` at runtime), and scope Save and other
buttons to the modal.

## 7. Navigation, login, and data

- **Navigate** with `driver.get(instanceUrl + "/lightning/r/Account/" + id + "/view")`, then wait for a page-specific
  element (see the URL table in `playwright-patterns.md`).
- **Log in** by opening the frontdoor URL built from an access token, never by typing credentials:
  `driver.get(instanceUrl + "/secur/frontdoor.jsp?sid=" + accessToken + "&retURL=" + URLEncoder.encode("/lightning/page/home", UTF_8))`.
  See `auth-and-test-data.md`, including how to get the token from the sf CLI and keep it out of logs.
- **Create and clean up data** with a small REST client using `java.net.http.HttpClient` and the same access token. Delete in
  `@AfterEach`, so cleanup runs even when the test fails.

## 8. A complete test

```java
class OpportunityTest {
  WebDriver driver; SalesforceApi sf; Session session;

  @BeforeEach void setUp() {
    session = Session.fromEnv();                  // SF_INSTANCE_URL + SF_ACCESS_TOKEN (from sf CLI in CI)
    sf = new SalesforceApi(session);
    driver = DriverFactory.chrome();
    new LightningBasePage(driver).loginViaFrontdoor(session.accessToken());
  }

  @AfterEach void tearDown() {
    try { sf.cleanup(); } finally { if (driver != null) driver.quit(); }
  }

  @Test void salesRepCreatesOpportunity() {
    String suffix = Long.toString(System.currentTimeMillis(), 36);
    String accountName = "ACME Test " + suffix;
    String accountId = sf.create("Account", Map.of("Name", accountName));

    RecordPage opp = new RecordPage(driver, "Opportunity").openNew()
        .fillText("Opportunity Name", "ACME - 100 seats " + suffix)
        .selectLookup("Account Name", accountName)
        .setCombobox("Stage", "Prospecting")
        .fillText("Close Date", "12/31/2027");      // locale-dependent: confirm
    String oppId = opp.save();
    sf.track(oppId);

    Map<String, Object> saved = sf.get("Opportunity", oppId, "StageName", "AccountId");
    assertThat(saved.get("StageName")).isEqualTo("Prospecting");
    assertThat(saved.get("AccountId")).isEqualTo(accountId);
  }
}
```
