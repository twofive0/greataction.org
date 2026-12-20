$(document).ready(async function () {
  window.globals = window.globals || {};
  // Root-relative, so it's always the same origin as the page
  // (localhost in dev, greataction.org in production): no CORS involved.
  window.globals.webroot = "/blog/";

  async function getData() {
    const url = globals.webroot + "index.json";
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Response status: ${response.status}`);
      }

      const result = await response.json();
      return result;
    } catch (error) {
      console.error(error.message);
    }
  }
  async function getPostContent(postUrl) {
    const url = globals.webroot + postUrl;
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Response status: ${response.status}`);
      }

      const result = await response.text();
      return result;
    } catch (error) {
      console.error(error.message);
    }
  }

  function setIndex() {
    for (const post of globals.index) {
      const postElement = document.createElement("div");
      postElement.classList.add("post");

      const titleElement = document.createElement("a");
      titleElement.href = "#" + post.url;
      titleElement.textContent = post.title;
      postElement.appendChild(titleElement);

      $(".column-one").append(postElement);
    }
  }

  async function addPosts() {
    for (const post of globals.index) {
      const content = await getPostContent(post.url);
      $('.column-two').append(getPostHTML(post.title, post.description, post.date, content, post.url));
    }
  }

  function getPostHTML(title, description, date, content, url) {
  
    const rawHtml = marked.parse(content);

    html_text = `<div id="${url}">
        <div class="blog-title">${title}</div>
        <div class="blog-date">${date}</div>
        <div class="blog-content">
          <p>
            ${rawHtml}
          </p>
        </div>
      </div>`;
    
    return html_text;

  }

  window.globals.index = await getData();

  console.log("globals.index:", globals.index);

  setIndex();
  addPosts();
});
