---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

This Selenium (Java) test passes on my laptop but fails about 1 in 3 runs in Jenkins. Can you fix it properly?

```java
@Test
public void createCase() throws Exception {
    driver.get("https://acme--uat.sandbox.my.salesforce.com");
    driver.findElement(By.id("username")).sendKeys("qa.agent@acme.com.uat");
    driver.findElement(By.id("password")).sendKeys("Winter2026!");
    driver.findElement(By.id("Login")).click();
    Thread.sleep(10000);
    driver.get("https://acme--uat.sandbox.lightning.force.com/lightning/o/Case/new");
    Thread.sleep(6000);
    driver.findElement(By.id("input-412")).sendKeys("Printer on fire");
    driver.findElement(By.xpath("/html/body/div[4]/div[2]/div/div[2]/div/div[2]/div/div/div[3]/div/div/div/div[1]/div/div/div[2]/div/div/div[1]/div/lightning-combobox/div/div[1]/lightning-base-combobox/div/div/div[1]/button")).click();
    Thread.sleep(2000);
    driver.findElement(By.xpath("//span[@title='High']")).click();
    driver.findElement(By.id("combobox-input-530")).sendKeys("Burlington Textiles");
    Thread.sleep(3000);
    driver.findElement(By.xpath("//ul/li[1]")).click();
    driver.findElement(By.xpath("//button[text()='Save']")).click();
    Thread.sleep(5000);
    // our custom LWC on the case page
    driver.findElement(By.cssSelector("c-case-sla-banner .sla-status")).getText().contains("On Track");
}
```
