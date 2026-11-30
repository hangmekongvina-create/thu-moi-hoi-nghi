(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const status = (id, message, good = true) => {
    const node = $(id);
    node.textContent = message;
    node.className = "status " + (good ? "is-good" : "is-bad");
  };

  const config = () => ({
    owner: $("owner").value.trim(),
    repo: $("repo").value.trim(),
    branch: $("branch").value.trim() || "main",
    token: $("token").value.trim()
  });

  const headers = () => ({
    Accept: "application/vnd.github+json",
    Authorization: "Bearer " + config().token,
    "X-GitHub-Api-Version": "2022-11-28"
  });

  const apiUrl = (path = "") => {
    const c = config();
    return `https://api.github.com/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}/contents/${path}`;
  };

  async function requestJson(url, options = {}) {
    const response = await fetch(url, { ...options, headers: { ...headers(), ...(options.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      let message = data.message || `GitHub API lỗi (${response.status}).`;
      if (response.status === 401) message = "Token không hợp lệ hoặc đã hết hạn. Hãy kiểm tra lại token.";
      if (response.status === 403) message = "Token chưa có quyền Contents: Read and write, hoặc GitHub đang giới hạn yêu cầu.";
      if (response.status === 404) message = "Không tìm thấy repository/branch. Kiểm tra username, tên repository và branch.";
      throw new Error(message);
    }
    return data;
  }

  async function checkConnection() {
    const c = config();
    if (!c.owner || !c.repo || !c.token) throw new Error("Vui lòng nhập GitHub username, repository và token.");
    const repo = await requestJson(`https://api.github.com/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}`);
    if (repo.private) throw new Error("Repository đang ở chế độ Private. Hãy chuyển repository sang Public để dùng GitHub Pages miễn phí.");
    await requestJson(`https://api.github.com/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}/branches/${encodeURIComponent(c.branch)}`);
    return `Kết nối thành công: ${repo.full_name} · branch ${c.branch}`;
  }

  const slugify = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "d").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

  const fileToBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Không đọc được file " + file.name));
    reader.readAsDataURL(file);
  });

  async function putFile(path, content, message) {
    let sha;
    const oldResponse = await fetch(apiUrl(encodeURI(path)), { headers: headers() });
    if (oldResponse.ok) {
      const old = await oldResponse.json();
      sha = old.sha;
    } else if (oldResponse.status !== 404) {
      const oldError = await oldResponse.json().catch(() => ({}));
      throw new Error(oldError.message || `Không kiểm tra được file cũ (${oldResponse.status}).`);
    }

    const body = { message, content, branch: config().branch };
    if (sha) body.sha = sha;

    return requestJson(apiUrl(encodeURI(path)), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  async function uploadAsset(path, file) {
    if (file.size > 18 * 1024 * 1024) {
      throw new Error(`File "${file.name}" lớn hơn 18 MB. Hãy giảm dung lượng rồi thử lại.`);
    }
    const base64 = await fileToBase64(file);
    await putFile(path, base64, "Upload invitation asset: " + path);
  }

  function fileExtension(file, fallback) {
    const ext = file.name.split(".").pop().toLowerCase();
    return /^[a-z0-9]{2,5}$/.test(ext) ? ext : fallback;
  }

  $("eventTitle").addEventListener("input", () => {
    if (!$("eventId").dataset.manual) $("eventId").value = slugify($("eventTitle").value);
  });
  $("eventId").addEventListener("input", () => {
    $("eventId").dataset.manual = "1";
    $("eventId").value = slugify($("eventId").value);
  });

  $("testConnection").addEventListener("click", async () => {
    const button = $("testConnection");
    button.disabled = true;
    status("connectStatus", "Đang kiểm tra kết nối…");
    try {
      status("connectStatus", await checkConnection());
    } catch (error) {
      status("connectStatus", error.message, false);
    } finally {
      button.disabled = false;
    }
  });

  $("publish").addEventListener("click", async () => {
    const button = $("publish");
    const result = $("publishedResult");
    button.disabled = true;
    result.hidden = true;
    status("publishStatus", "Đang chuẩn bị xuất bản…");

    try {
      await checkConnection();

      const title = $("eventTitle").value.trim();
      const id = slugify($("eventId").value || title);
      const subtitle = $("subtitle").value.trim();
      const pdf = $("pdf").files[0];
      const pages = Array.from($("pages").files);
      const cover = $("cover").files[0];
      const music = $("music").files[0];

      if (!title || !id) throw new Error("Vui lòng nhập tên sự kiện và mã thư mời.");
      if (!pdf && pages.length === 0) throw new Error("Hãy chọn một file PDF hoặc ít nhất một ảnh trang.");

      const dir = `invitations/${id}/`;
      const data = {
        id, title, subtitle,
        cover: null, pdf: null, pages: [], music: null,
        updatedAt: new Date().toISOString()
      };

      status("publishStatus", "Đang tải ảnh bìa và nội dung…");

      if (cover) {
        const ext = fileExtension(cover, "png");
        data.cover = dir + "cover." + ext;
        await uploadAsset(data.cover, cover);
      }

      if (pdf) {
        data.pdf = dir + "invitation.pdf";
        await uploadAsset(data.pdf, pdf);
      } else {
        for (let index = 0; index < pages.length; index++) {
          const file = pages[index];
          const ext = fileExtension(file, "png");
          const path = dir + `page-${String(index + 1).padStart(2, "0")}.${ext}`;
          await uploadAsset(path, file);
          data.pages.push(path);
        }
      }

      if (music) {
        data.music = dir + "background.mp3";
        await uploadAsset(data.music, music);
      }

      status("publishStatus", "Đang lưu dữ liệu thư mời…");
      const json = JSON.stringify(data, null, 2);
      const encoded = btoa(unescape(encodeURIComponent(json)));
      await putFile(`data/invitations/${id}.json`, encoded, "Publish invitation " + id);

      const base = new URL("./", location.href).href;
      const inviteUrl = base + "invite.html?id=" + encodeURIComponent(id);

      result.hidden = false;
      result.replaceChildren();
      const heading = document.createElement("strong");
      heading.textContent = "Đã xuất bản dữ liệu lên GitHub.";
      const link = document.createElement("a");
      link.href = inviteUrl;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = inviteUrl;
      const paragraph = document.createElement("p");
      paragraph.appendChild(link);
      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "button button-secondary";
      copy.textContent = "SAO CHÉP ĐƯỜNG LINK";
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(inviteUrl);
          status("publishStatus", "Đã sao chép đường link.");
        } catch {
          status("publishStatus", "Không thể tự sao chép. Hãy bôi đen và sao chép đường link bên trên.", false);
        }
      });
      result.append(heading, paragraph, copy);
      status("publishStatus", "Xuất bản thành công. GitHub Pages có thể cần 1–5 phút để cập nhật.");
    } catch (error) {
      status("publishStatus", error.message || "Có lỗi khi xuất bản thư mời.", false);
    } finally {
      button.disabled = false;
    }
  });
})();
