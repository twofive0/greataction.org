$(document).ready(async function () {
  window.globals = window.globals || {};
  window.globals.webroot = "http://localhost:8000/blog/";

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

      const titleElement = document.createElement("h2");
      titleElement.textContent = post.title;
      postElement.appendChild(titleElement);

      $(".column-one").append(postElement);
    }
  }

  function addPosts() {
    for (const post of globals.index) {
      const postElement = document.createElement("div");
      postElement.classList.add("post");

      const titleElement = document.createElement("h2");
      titleElement.textContent = post.title;
      postElement.appendChild(titleElement);

      const descriptionElement = document.createElement("p");
      descriptionElement.textContent = post.description;
      postElement.appendChild(descriptionElement);

      const dateElement = document.createElement("p");
      dateElement.textContent = post.date;
      postElement.appendChild(dateElement);

      const contentElement = document.createElement("div");
      contentElement.classList.add("post-content");
      postElement.appendChild(contentElement);

      $(".column-two").append(postElement);

      getPostContent(post.url).then((content) => {
        contentElement.innerHTML = marked.parse(content);
      });
    }
  }

  window.globals.index = await getData();

  console.log("globals.index:", globals.index);

  setIndex();
  addPosts();
});
