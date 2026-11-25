import assert from "node:assert/strict";
import test from "node:test";
import { articleDeepLink, articleListUrl, resolveArticleSelection, selectedArticleId } from "./article-navigation";

test("article deep links stay on the article list route", () => {
  assert.equal(articleDeepLink("article / 1"), "/wechat?article=article%20%2F%201");
  assert.equal(selectedArticleId("?article=article%20%2F%201&filter=carousel"), "article / 1");
});

test("closing a reader removes only the article selection", () => {
  assert.equal(
    articleListUrl({ pathname: "/wechat", search: "?article=article-1&filter=carousel", hash: "#library" }),
    "/wechat?filter=carousel#library",
  );
});

test("article selection distinguishes absent, found, and missing deep links", () => {
  const articles = [{ id: "article-1", title: "文章一" }];

  assert.deepEqual(resolveArticleSelection("", articles), { state: "none" });
  assert.deepEqual(resolveArticleSelection("?article=article-1", articles), {
    state: "found",
    article: articles[0],
  });
  assert.deepEqual(resolveArticleSelection("?article=missing", articles), {
    state: "missing",
    articleId: "missing",
  });
});
