console.log('Admin JS v7 loaded (Security Hardened)');

const state = {
    token: '', // トークンはメモリ内のみ保持（sessionStorageから初期読み込み後は削除）
    owner: '0komeda',
    repo: 'yanpapa-corporate',
    issues: [],
    selectedId: null,
    currentView: 'auth',
    isBusy: false
};

const els = {
    views: {
        auth: document.getElementById('view-auth'),
        list: document.getElementById('view-list'),
        editor: document.getElementById('view-editor')
    },
    ghToken: document.getElementById('gh-token'),
    btnConnect: document.getElementById('btn-connect'),
    issueList: document.getElementById('issue-list'),

    // List actions
    btnReload: document.getElementById('btn-reload'),
    btnGoAdd: document.getElementById('btn-go-add'),
    btnGoEdit: document.getElementById('btn-go-edit'),
    btnDelete: document.getElementById('btn-delete'),

    // Editor fields
    editorTitle: document.getElementById('editor-title'),
    editorForm: document.getElementById('editor-form'),
    editNumber: document.getElementById('edit-number'),
    edTitle: document.getElementById('ed-title'),
    edDate: document.getElementById('ed-date'),
    edTags: document.getElementById('ed-tags'),
    edImage: document.getElementById('ed-image'),
    btnSave: document.getElementById('btn-save'),
    btnBack: document.getElementById('btn-back'),

    // Components
    msg: document.getElementById('msg'),
    dropZone: document.getElementById('drop-zone'),
    fileInput: document.getElementById('file-input'),
    imgPreview: document.getElementById('img-preview')
};

// --- Initialization ---

// セキュリティ改善: sessionStorageから読み込み後、即座に削除
const storedToken = sessionStorage.getItem('gh_token');
if (storedToken) {
    state.token = storedToken;
    els.ghToken.value = storedToken;
    sessionStorage.removeItem('gh_token'); // 即座に削除
}

// ページ離脱時にトークンをクリア
window.addEventListener('beforeunload', () => {
    state.token = '';
    sessionStorage.removeItem('gh_token');
});

// Global buttons
els.btnConnect.addEventListener('click', connect);
els.btnReload.addEventListener('click', fetchIssues);
els.btnGoAdd.addEventListener('click', () => {
    clearForm();
    showView('editor');
});
els.btnBack.addEventListener('click', () => showView('list'));
els.btnGoEdit.addEventListener('click', () => {
    if (state.selectedId) {
        const issue = state.issues.find(i => i.number == state.selectedId);
        if (issue) {
            loadIssueToForm(issue);
            showView('editor');
        }
    }
});
els.btnDelete.addEventListener('click', () => {
    if (state.selectedId) {
        closeIssue(state.selectedId);
    }
});

els.editorForm.addEventListener('submit', (e) => {
    e.preventDefault();
    saveIssue();
});

// File Upload
if (els.dropZone) {
    els.dropZone.addEventListener('dragover', (e) => { e.preventDefault(); els.dropZone.style.borderColor = '#007bff'; });
    els.dropZone.addEventListener('dragleave', (e) => { e.preventDefault(); els.dropZone.style.borderColor = '#ccc'; });
    els.dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        els.dropZone.style.borderColor = '#ccc';
        if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
    });
    els.dropZone.addEventListener('click', () => els.fileInput.click());
}
els.fileInput.addEventListener('change', (e) => {
    if (e.target.files.length) handleFile(e.target.files[0]);
});

// --- View Controller ---

function showView(name) {
    state.currentView = name;
    Object.keys(els.views).forEach(k => {
        els.views[k].classList.toggle('active-view', k === name);
    });
    if (name === 'list') {
        updateActionButtons();
    }
}

function updateActionButtons() {
    const hasSelection = !!state.selectedId;
    els.btnGoEdit.disabled = !hasSelection;
    els.btnDelete.disabled = !hasSelection;
}

// --- Auth & API ---

async function connect() {
    const t = els.ghToken.value.trim();
    if (!t) return alert('トークンを入力してください');

    state.token = t;
    // セキュリティ改善: sessionStorageには保存しない

    showView('list');
    await fetchIssues();
}

async function fetchIssues() {
    if (state.isBusy) return;
    state.isBusy = true;

    // セキュリティ改善: innerHTMLの代わりにtextContentを使用
    els.issueList.textContent = '';
    const loadingLi = document.createElement('li');
    loadingLi.style.padding = '40px';
    loadingLi.style.textAlign = 'center';
    loadingLi.style.color = '#888';
    loadingLi.textContent = '作品を読み込み中...';
    els.issueList.appendChild(loadingLi);

    state.selectedId = null;
    updateActionButtons();

    try {
        const url = `https://api.github.com/repos/${state.owner}/${state.repo}/issues?state=open&per_page=100`;
        const res = await fetch(url, {
            headers: {
                'Authorization': `token ${state.token}`,
                'Accept': 'application/vnd.github.v3+json'
            }
        });

        if (!res.ok) {
            // セキュリティ改善: エラーメッセージをサニタイズ
            if (res.status === 401) throw new Error('UNAUTHORIZED');
            if (res.status === 403) throw new Error('FORBIDDEN');
            throw new Error('API_ERROR');
        }
        const data = await res.json();
        state.issues = data.filter(i => !i.pull_request);
        renderList();
    } catch (e) {
        console.error('Fetch error:', e);
        // セキュリティ改善: ユーザーフレンドリーなエラーメッセージ
        els.issueList.textContent = '';
        const errorLi = document.createElement('li');
        errorLi.style.padding = '20px';
        errorLi.style.color = 'red';
        errorLi.style.textAlign = 'center';

        if (e.message === 'UNAUTHORIZED') {
            errorLi.textContent = '認証に失敗しました。トークンを確認してください。';
        } else if (e.message === 'FORBIDDEN') {
            errorLi.textContent = 'アクセスが拒否されました。権限を確認してください。';
        } else {
            errorLi.textContent = '通信エラーが発生しました。しばらくしてから再度お試しください。';
        }
        els.issueList.appendChild(errorLi);
    } finally {
        state.isBusy = false;
    }
}

function renderList() {
    // パフォーマンス改善: DocumentFragmentを使用
    const fragment = document.createDocumentFragment();
    els.issueList.textContent = '';

    if (state.issues.length === 0) {
        const emptyLi = document.createElement('li');
        emptyLi.style.padding = '40px';
        emptyLi.style.textAlign = 'center';
        emptyLi.style.color = '#888';
        emptyLi.textContent = '作品が登録されていません';
        els.issueList.appendChild(emptyLi);
        return;
    }

    state.issues.forEach(issue => {
        const li = document.createElement('li');
        li.className = 'issue-item';

        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'issue-select';
        radio.value = issue.number;
        radio.onclick = (e) => {
            e.stopPropagation();
            state.selectedId = issue.number;
            updateActionButtons();
        };

        li.onclick = () => {
            radio.checked = true;
            state.selectedId = issue.number;
            updateActionButtons();
        };

        const info = document.createElement('div');
        info.className = 'issue-info';

        const numberSpan = document.createElement('span');
        numberSpan.className = 'issue-number';
        numberSpan.textContent = `#${issue.number}`;

        const titleStrong = document.createElement('strong');
        titleStrong.textContent = issue.title;

        info.appendChild(numberSpan);
        info.appendChild(document.createTextNode(' '));
        info.appendChild(titleStrong);

        li.appendChild(radio);
        li.appendChild(info);
        fragment.appendChild(li);
    });

    els.issueList.appendChild(fragment);
}

// --- Editor Logic ---

function handleFile(file) {
    if (!file.type.startsWith('image/')) return alert('画像のみ選択可能です');
    const reader = new FileReader();
    reader.onload = (e) => {
        els.imgPreview.src = e.target.result;
        els.imgPreview.style.display = 'block';
    };
    reader.readAsDataURL(file);
    uploadImage(file);
}

async function uploadImage(file) {
    status('画像をアップロード中...', 'blue');
    setBusy(true);

    try {
        const content = await readFileAsBase64(file);
        const fileName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
        const path = `images/uploads/${fileName}`;
        const url = `https://api.github.com/repos/${state.owner}/${state.repo}/contents/${path}`;

        const res = await fetch(url, {
            method: 'PUT',
            headers: {
                'Authorization': `token ${state.token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                message: `Upload image: ${fileName}`,
                content: content
            })
        });

        if (!res.ok) {
            console.error('Upload failed:', res.status);
            throw new Error('UPLOAD_FAILED');
        }
        const data = await res.json();
        els.edImage.value = data.content.download_url;
        status('画像のアップロード完了', 'green');
    } catch (e) {
        console.error('Upload error:', e);
        status('アップロードに失敗しました', 'red');
    } finally {
        setBusy(false);
    }
}

async function saveIssue() {
    setBusy(true);
    status('保存中...', 'blue');

    const num = els.editNumber.value;
    const title = els.edTitle.value.trim();
    const date = els.edDate.value;
    const tagsArr = els.edTags.value.split(',').map(t => t.trim()).filter(Boolean);
    const imgUrl = els.edImage.value.trim();

    if (!title) {
        alert('タイトルを入力してください');
        setBusy(false);
        return;
    }

    let body = `---\ntitle: ${title}\ndate: ${date}\n`;
    if (tagsArr.length) {
        body += `tags:\n`;
        tagsArr.forEach(t => body += `  - ${t}\n`);
    }
    body += `---\n\n`;
    if (imgUrl) body += `![](${imgUrl})\n`;

    const payload = { title, body, labels: ['gallery', ...tagsArr] };

    console.log('Saving issue:', { num, title, date, tags: tagsArr, imgUrl });
    console.log('Payload:', payload);

    try {
        const url = `https://api.github.com/repos/${state.owner}/${state.repo}/issues` + (num ? `/${num}` : '');
        const method = num ? 'PATCH' : 'POST';

        const res = await fetch(url, {
            method,
            headers: {
                'Authorization': `token ${state.token}`,
                'Accept': 'application/vnd.github.v3+json',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            const errorText = await res.text();
            console.error('Save failed:', res.status, errorText);
            throw new Error(`保存失敗 (${res.status}): ${errorText.substring(0, 100)}`);
        }

        const result = await res.json();
        console.log('Save successful:', result);

        status('保存しました！ 一覧に戻ります...', 'green');
        setTimeout(() => {
            showView('list');
            fetchIssues();
        }, 1000);
    } catch (e) {
        console.error('Save error:', e);
        status(`保存に失敗しました: ${e.message}`, 'red');
    } finally {
        setBusy(false);
    }
}

async function closeIssue(id) {
    if (!confirm(`作品 #${id} を削除してもよろしいですか？`)) return;
    if (!confirm('本当に削除しますか？ この操作は取り消せません。')) return;

    setBusy(true);
    try {
        const url = `https://api.github.com/repos/${state.owner}/${state.repo}/issues/${id}`;
        const res = await fetch(url, {
            method: 'PATCH',
            headers: {
                'Authorization': `token ${state.token}`,
                'Accept': 'application/vnd.github.v3+json',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ state: 'closed' })
        });

        if (!res.ok) {
            console.error('Delete failed:', res.status);
            throw new Error('DELETE_FAILED');
        }
        fetchIssues();
    } catch (e) {
        console.error('Delete error:', e);
        alert('削除に失敗しました');
    } finally {
        setBusy(false);
    }
}

// --- Helpers ---

function status(txt, color) {
    els.msg.textContent = txt;
    els.msg.style.display = 'block';
    els.msg.style.color = color;
    els.msg.style.backgroundColor = color === 'green' ? '#e6fffa' : (color === 'red' ? '#fff5f5' : '#f0f4f8');
}

function setBusy(b) {
    state.isBusy = b;
    els.btnSave.disabled = b;
    document.body.style.cursor = b ? 'wait' : 'default';
}

function clearForm() {
    els.editNumber.value = '';
    els.editorTitle.textContent = '新規作品の登録';
    els.editorForm.reset();
    els.edDate.valueAsDate = new Date();
    els.imgPreview.style.display = 'none';
    els.msg.style.display = 'none';
}

function loadIssueToForm(issue) {
    els.editNumber.value = issue.number;
    els.editorTitle.textContent = `作品の編集 (#${issue.number})`;

    // Frontmatter parser with improved tag handling
    const fmMatch = issue.body.match(/---\r?\n([\s\S]+?)\r?\n---/);
    let tagsFromFrontmatter = [];

    if (fmMatch) {
        const fm = fmMatch[1];
        const t = fm.match(/^title:\s*(.+)$/m);
        const d = fm.match(/^date:\s*(\d{4}-\d{2}-\d{2})/m);

        // Improved tags regex - handles both single and multi-line
        const tagsMatch = fm.match(/^tags:\s*\[(.+?)\]$/m) || fm.match(/tags:\s*\n((?:\s*-\s*.+\n?)+)/);

        els.edTitle.value = t ? t[1].trim() : issue.title;
        els.edDate.value = d ? d[1] : '';

        if (tagsMatch) {
            if (tagsMatch[0].includes('[')) {
                // Array format: tags: [tag1, tag2]
                tagsFromFrontmatter = tagsMatch[1].split(',').map(s => s.trim()).filter(Boolean);
            } else {
                // YAML list format: tags:\n  - tag1\n  - tag2
                tagsFromFrontmatter = tagsMatch[1].split('\n')
                    .map(s => s.replace(/-\s*/, '').trim())
                    .filter(Boolean);
            }
        }
    } else {
        els.edTitle.value = issue.title;
        els.edDate.value = issue.created_at ? issue.created_at.slice(0, 10) : '';
    }

    // Combine tags from frontmatter and GitHub labels (excluding 'gallery')
    const tagsFromLabels = (issue.labels || [])
        .map(l => typeof l === 'string' ? l : l.name)
        .filter(name => name !== 'gallery');

    // Merge and deduplicate tags
    const allTags = [...new Set([...tagsFromFrontmatter, ...tagsFromLabels])];
    els.edTags.value = allTags.join(', ');

    // Image URL
    const imgMatch = issue.body.match(/!\[.*?\]\((https:\/\/.+?)\)/);
    els.edImage.value = imgMatch ? imgMatch[1] : '';
    if (els.edImage.value) {
        els.imgPreview.src = els.edImage.value;
        els.imgPreview.style.display = 'block';
    } else {
        els.imgPreview.style.display = 'none';
    }
    els.msg.style.display = 'none';
}

function readFileAsBase64(file) {
    return new Promise((r, j) => {
        const fr = new FileReader();
        fr.onload = () => r(fr.result.split(',')[1]);
        fr.onerror = j;
        fr.readAsDataURL(file);
    });
}
