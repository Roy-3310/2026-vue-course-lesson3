<script setup>
import { ref, onMounted } from "vue";
import axios from "axios";
// 從 bootstrap 引入 Modal 類別，用 JS 控制彈窗的開關
import Modal from "bootstrap/js/dist/modal";

const v_r = "v2";
const API_BASE = `https://ec-course-api.hexschool.io/${v_r}`;
const API_PATH = "royz";

const formData = ref({
  username: "",
  password: "",
});

const isAuth = ref(false);
const products = ref([]);
// pagination：後台產品 API 一頁最多 10 筆，用它記錄目前頁數與總頁數
const pagination = ref({});

// 產品表單的預設值（新增時用）
// 用函式回傳「新物件」，每次呼叫都是全新的一份，不會互相影響
const getEmptyProduct = () => ({
  title: "",
  category: "",
  origin_price: 0,
  price: 0,
  unit: "",
  description: "",
  content: "",
  is_enabled: 0,
  imageUrl: "",
  imagesUrl: [],
});

// tempProduct：Modal 表單正在編輯的產品資料
const tempProduct = ref(getEmptyProduct());
// isNew：true 代表「新增」，false 代表「編輯」，用來決定打 POST 還是 PUT
const isNew = ref(true);

// 用 ref 綁定 template 中的 DOM 元素，掛載後再建立 Modal 實體
const productModalRef = ref(null);
const delModalRef = ref(null);
const detailModalRef = ref(null);
let productModal = null;
let delModal = null;
let detailModal = null;

// detailProduct：查看細節用的產品（只顯示不修改，所以直接用參考即可）
// 跟 tempProduct 分開，避免查看細節時影響到編輯表單
const detailProduct = ref({});

// ---------- 登入相關 ----------

/**
 * 取得產品列表
 * @param {number} page 第幾頁，預設第 1 頁
 */
const getData = async (page = 1) => {
  try {
    const response = await axios.get(
      `${API_BASE}/api/${API_PATH}/admin/products?page=${page}`,
    );
    products.value = response.data.products;
    pagination.value = response.data.pagination;
  } catch (error) {
    // ?. 是 optional chaining：前面是 undefined 時不會報錯，直接回傳 undefined
    console.error(error.response?.data?.message);
  }
};

const handleSubmit = async () => {
  try {
    const response = await axios.post(
      `${API_BASE}/admin/signin`,
      formData.value,
    );
    // 解構賦值：從 response.data 取出 token 與 expired
    const { token, expired } = response.data;

    // 把 token 存進 cookie，重新整理頁面後仍可取回
    // expires 設定 cookie 到期時間，需轉成 UTC 字串格式
    document.cookie = `hexToken=${token}; path=/; expires=${new Date(expired).toUTCString()};`;

    // 設定 axios 預設 header：之後每一支 API 都會自動帶上 token
    axios.defaults.headers.common.Authorization = token;
    await getData();
    isAuth.value = true; // 切換到產品頁
  } catch (error) {
    alert(`登入失敗：${error.response?.data?.message}`);
  }
};

// 清除登入狀態：刪除 cookie 與 axios header（登出、驗證失敗時共用）
const clearAuth = () => {
  // 把 expires 設成過去的時間，瀏覽器就會刪掉 cookie；path 要跟寫入時一樣
  document.cookie = "hexToken=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT;";
  delete axios.defaults.headers.common.Authorization;
};

// 檢查是否已登入
// 從 cookie 讀出 token，打 /api/user/check 驗證是否有效
const checkLogin = async () => {
  // document.cookie 長這樣："a=1; hexToken=xxxx; b=2"
  // split("; ") 拆成陣列 → find 找出 hexToken 那一項 → 再用 "=" 拆出值
  const token = document.cookie
    .split("; ")
    .find((row) => row.startsWith("hexToken="))
    ?.split("=")[1];

  // 沒有 token 就不用驗證，直接停在登入頁
  if (!token) return;

  axios.defaults.headers.common.Authorization = token;
  try {
    await axios.post(`${API_BASE}/api/user/check`);
    await getData();
    isAuth.value = true;
  } catch (error) {
    // token 過期或無效：清掉舊 token，留在登入頁
    console.error(error.response?.data?.message);
    clearAuth();
  }
};

/**
 * 登出
 * - 通知後端讓 token 失效 → 清除 cookie 與 axios header → 回到登入頁
 */
const logout = async () => {
  try {
    await axios.post(`${API_BASE}/logout`);
  } catch (error) {
    // 就算 API 失敗（例如 token 早就過期），前端仍要繼續清除
    console.error(error.response?.data?.message);
  }
  clearAuth();

  // 重置畫面資料，切回登入頁
  products.value = [];
  formData.value = { username: "", password: "" };
  isAuth.value = false;
};

// ---------- 產品新增 / 編輯 / 刪除 ----------

/**
 * 開啟 Modal
 * @param {'new' | 'edit' | 'delete' | 'detail'} type 要開哪一種
 * @param {object} item 被點擊的產品（新增時不用傳）
 */
const openModal = (type, item) => {
  if (type === "new") {
    isNew.value = true;
    tempProduct.value = getEmptyProduct();
    productModal.show();
  } else if (type === "edit") {
    isNew.value = false;
    // 注意：物件是「傳參考」：直接 tempProduct.value = item 的話，
    // 在表單裡打字會同步改到列表上的資料（即使沒按確認）。
    // 所以用展開運算子複製一份；imagesUrl 是陣列（也是參考），要另外複製
    tempProduct.value = {
      ...item,
      imagesUrl: item.imagesUrl ? [...item.imagesUrl] : [],
    };
    productModal.show();
  } else if (type === "delete") {
    tempProduct.value = { ...item };
    delModal.show();
  } else if (type === "detail") {
    detailProduct.value = item;
    detailModal.show();
  }
};

/**
 * 新增或更新產品
 * - 新增：POST /api/{path}/admin/product
 * - 編輯：PUT  /api/{path}/admin/product/{id}
 */
const updateProduct = async () => {
  let url = `${API_BASE}/api/${API_PATH}/admin/product`;
  let method = "post";
  if (!isNew.value) {
    url = `${API_BASE}/api/${API_PATH}/admin/product/${tempProduct.value.id}`;
    method = "put";
  }

  // API 規定資料要包在 data 物件裡；價格要是數字，所以用 Number() 轉型
  const data = {
    ...tempProduct.value,
    origin_price: Number(tempProduct.value.origin_price),
    price: Number(tempProduct.value.price),
    // 過濾掉空白的圖片網址
    imagesUrl: tempProduct.value.imagesUrl.filter((url) => url),
  };

  try {
    // axios[method] 等同 axios.post 或 axios.put
    const response = await axios[method](url, { data });
    alert(response.data.message);
    productModal.hide();
    // 新增後回第 1 頁；編輯後留在目前這頁
    await getData(isNew.value ? 1 : pagination.value.current_page);
  } catch (error) {
    // 欄位驗證失敗時 message 會是陣列，用 join 串起來
    const message = error.response?.data?.message;
    alert(`操作失敗：${Array.isArray(message) ? message.join("、") : message}`);
  }
};

// 刪除產品：DELETE /api/{path}/admin/product/{id}
const deleteProduct = async () => {
  try {
    const response = await axios.delete(
      `${API_BASE}/api/${API_PATH}/admin/product/${tempProduct.value.id}`,
    );
    alert(response.data.message);
    delModal.hide();
    await getData(pagination.value.current_page);
  } catch (error) {
    alert(`刪除失敗：${error.response?.data?.message}`);
  }
};

// 多圖：新增一個空欄位讓使用者填網址
const addImage = () => {
  tempProduct.value.imagesUrl.push("");
};
// 多圖：刪除最後一張
const removeImage = () => {
  tempProduct.value.imagesUrl.pop();
};

// 元件掛載後：建立 Modal 實體，並檢查登入狀態
onMounted(() => {
  productModal = new Modal(productModalRef.value);
  delModal = new Modal(delModalRef.value);
  detailModal = new Modal(detailModalRef.value);
  checkLogin();
});
</script>

<template>
  <!-- 登入頁 -->
  <div v-if="!isAuth" class="login-page">
    <div class="container">
      <div class="row justify-content-center">
        <h1 class="h3 mb-3 font-weight-normal">請先登入</h1>
        <div class="col-8">
          <form id="form" class="form-signin" @submit.prevent="handleSubmit">
            <div class="form-floating mb-3">
              <input
                type="email"
                class="form-control"
                id="username"
                placeholder="name@example.com"
                v-model="formData.username"
                required
                autofocus
              />
              <label for="username">Email address</label>
            </div>
            <div class="form-floating">
              <input
                type="password"
                class="form-control"
                id="password"
                placeholder="Password"
                v-model="formData.password"
                required
              />
              <label for="password">Password</label>
            </div>
            <button class="btn btn-lg btn-primary w-100 mt-3" type="submit">
              登入
            </button>
          </form>
        </div>
      </div>
      <p class="mt-5 mb-3 text-muted">&copy; 2021~∞ - 六角學院</p>
    </div>
  </div>

  <!-- 產品頁 -->
  <div v-else class="container">
    <div class="d-flex justify-content-between align-items-center pt-4">
      <h2 class="mb-0">產品列表</h2>
      <div>
        <button
          type="button"
          class="btn btn-primary me-2"
          @click="openModal('new')"
        >
          建立新的產品
        </button>
        <button type="button" class="btn btn-outline-danger" @click="logout">
          登出
        </button>
      </div>
    </div>
    <table class="table mt-4 align-middle">
      <thead>
        <tr>
          <th width="120">分類</th>
          <th>產品名稱</th>
          <th width="120">原價</th>
          <th width="120">售價</th>
          <th width="100">是否啟用</th>
          <th width="200">操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in products" :key="item.id">
          <td>{{ item.category }}</td>
          <td>{{ item.title }}</td>
          <td class="text-end">{{ item.origin_price }}</td>
          <td class="text-end">{{ item.price }}</td>
          <td>
            <!-- 啟用／未啟用用不同顏色標示 -->
            <span v-if="item.is_enabled" class="text-success">啟用</span>
            <span v-else class="text-danger">未啟用</span>
          </td>
          <td>
            <div class="btn-group">
              <button
                type="button"
                class="btn btn-outline-secondary btn-sm"
                @click="openModal('detail', item)"
              >
                查看細節
              </button>
              <button
                type="button"
                class="btn btn-outline-primary btn-sm"
                @click="openModal('edit', item)"
              >
                編輯
              </button>
              <button
                type="button"
                class="btn btn-outline-danger btn-sm"
                @click="openModal('delete', item)"
              >
                刪除
              </button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>

    <!-- 分頁：後台 API 一頁 10 筆，產品超過 10 個時需要換頁 -->
    <nav v-if="pagination.total_pages > 1">
      <ul class="pagination justify-content-center">
        <li class="page-item" :class="{ disabled: !pagination.has_pre }">
          <a
            class="page-link"
            href="#"
            @click.prevent="getData(pagination.current_page - 1)"
            >上一頁</a
          >
        </li>
        <li
          v-for="page in pagination.total_pages"
          :key="page"
          class="page-item"
          :class="{ active: page === pagination.current_page }"
        >
          <a class="page-link" href="#" @click.prevent="getData(page)">{{
            page
          }}</a>
        </li>
        <li class="page-item" :class="{ disabled: !pagination.has_next }">
          <a
            class="page-link"
            href="#"
            @click.prevent="getData(pagination.current_page + 1)"
            >下一頁</a
          >
        </li>
      </ul>
    </nav>
  </div>

  <!-- 產品 Modal（新增 / 編輯共用）
       放在 v-if 外面，確保 onMounted 時 DOM 一定存在，才能建立 Modal 實體 -->
  <div
    ref="productModalRef"
    class="modal fade"
    tabindex="-1"
    aria-labelledby="productModalLabel"
    aria-hidden="true"
  >
    <div class="modal-dialog modal-xl">
      <div class="modal-content border-0">
        <div class="modal-header bg-dark text-white">
          <h5 id="productModalLabel" class="modal-title">
            {{ isNew ? "新增產品" : "編輯產品" }}
          </h5>
          <button
            type="button"
            class="btn-close btn-close-white"
            data-bs-dismiss="modal"
            aria-label="Close"
          ></button>
        </div>
        <div class="modal-body">
          <div class="row">
            <!-- 左側：圖片 -->
            <div class="col-sm-4">
              <div class="mb-3">
                <label for="imageUrl" class="form-label">主要圖片網址</label>
                <input
                  id="imageUrl"
                  v-model="tempProduct.imageUrl"
                  type="text"
                  class="form-control"
                  placeholder="請輸入圖片連結"
                />
                <img
                  v-if="tempProduct.imageUrl"
                  class="img-fluid mt-2"
                  :src="tempProduct.imageUrl"
                  alt="主圖預覽"
                />
              </div>
              <h6>多圖新增</h6>
              <div
                v-for="(url, index) in tempProduct.imagesUrl"
                :key="index"
                class="mb-2"
              >
                <input
                  v-model="tempProduct.imagesUrl[index]"
                  type="text"
                  class="form-control"
                  :placeholder="`圖片網址 ${index + 1}`"
                />
                <img
                  v-if="url"
                  class="img-fluid mt-2"
                  :src="url"
                  :alt="`副圖 ${index + 1}`"
                />
              </div>
              <div class="d-flex gap-2">
                <button
                  type="button"
                  class="btn btn-outline-primary btn-sm w-100"
                  @click="addImage"
                >
                  新增圖片
                </button>
                <button
                  v-if="tempProduct.imagesUrl.length"
                  type="button"
                  class="btn btn-outline-danger btn-sm w-100"
                  @click="removeImage"
                >
                  刪除圖片
                </button>
              </div>
            </div>

            <!-- 右側：文字欄位 -->
            <div class="col-sm-8">
              <div class="mb-3">
                <label for="title" class="form-label">標題</label>
                <input
                  id="title"
                  v-model="tempProduct.title"
                  type="text"
                  class="form-control"
                  placeholder="請輸入標題"
                />
              </div>
              <div class="row">
                <div class="mb-3 col-md-6">
                  <label for="category" class="form-label">分類</label>
                  <input
                    id="category"
                    v-model="tempProduct.category"
                    type="text"
                    class="form-control"
                    placeholder="請輸入分類"
                  />
                </div>
                <div class="mb-3 col-md-6">
                  <label for="unit" class="form-label">單位</label>
                  <input
                    id="unit"
                    v-model="tempProduct.unit"
                    type="text"
                    class="form-control"
                    placeholder="請輸入單位"
                  />
                </div>
              </div>
              <div class="row">
                <div class="mb-3 col-md-6">
                  <label for="origin_price" class="form-label">原價</label>
                  <!-- v-model.number：自動把輸入值轉成數字 -->
                  <input
                    id="origin_price"
                    v-model.number="tempProduct.origin_price"
                    type="number"
                    min="0"
                    class="form-control"
                    placeholder="請輸入原價"
                  />
                </div>
                <div class="mb-3 col-md-6">
                  <label for="price" class="form-label">售價</label>
                  <input
                    id="price"
                    v-model.number="tempProduct.price"
                    type="number"
                    min="0"
                    class="form-control"
                    placeholder="請輸入售價"
                  />
                </div>
              </div>
              <hr />
              <div class="mb-3">
                <label for="description" class="form-label">產品描述</label>
                <textarea
                  id="description"
                  v-model="tempProduct.description"
                  class="form-control"
                  rows="3"
                  placeholder="請輸入產品描述"
                ></textarea>
              </div>
              <div class="mb-3">
                <label for="content" class="form-label">說明內容</label>
                <textarea
                  id="content"
                  v-model="tempProduct.content"
                  class="form-control"
                  rows="3"
                  placeholder="請輸入說明內容"
                ></textarea>
              </div>
              <div class="form-check">
                <!-- API 的 is_enabled 是 1 / 0，用 true-value / false-value 對應 -->
                <input
                  id="is_enabled"
                  v-model="tempProduct.is_enabled"
                  class="form-check-input"
                  type="checkbox"
                  :true-value="1"
                  :false-value="0"
                />
                <label class="form-check-label" for="is_enabled"
                  >是否啟用</label
                >
              </div>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button
            type="button"
            class="btn btn-outline-secondary"
            data-bs-dismiss="modal"
          >
            取消
          </button>
          <button type="button" class="btn btn-primary" @click="updateProduct">
            確認
          </button>
        </div>
      </div>
    </div>
  </div>

  <!-- 刪除確認 Modal -->
  <div
    ref="delModalRef"
    class="modal fade"
    tabindex="-1"
    aria-labelledby="delModalLabel"
    aria-hidden="true"
  >
    <div class="modal-dialog">
      <div class="modal-content border-0">
        <div class="modal-header bg-danger text-white">
          <h5 id="delModalLabel" class="modal-title">刪除產品</h5>
          <button
            type="button"
            class="btn-close btn-close-white"
            data-bs-dismiss="modal"
            aria-label="Close"
          ></button>
        </div>
        <div class="modal-body">
          是否刪除
          <strong class="text-danger">{{ tempProduct.title }}</strong>
          商品（刪除後將無法恢復）。
        </div>
        <div class="modal-footer">
          <button
            type="button"
            class="btn btn-outline-secondary"
            data-bs-dismiss="modal"
          >
            取消
          </button>
          <button type="button" class="btn btn-danger" @click="deleteProduct">
            確認刪除
          </button>
        </div>
      </div>
    </div>
  </div>

  <!-- 產品細節 Modal（只供查看） -->
  <div
    ref="detailModalRef"
    class="modal fade"
    tabindex="-1"
    aria-labelledby="detailModalLabel"
    aria-hidden="true"
  >
    <div class="modal-dialog modal-lg">
      <div class="modal-content border-0">
        <div class="modal-header">
          <h5 id="detailModalLabel" class="modal-title">
            {{ detailProduct.title }}
            <span class="badge bg-primary ms-2">{{
              detailProduct.category
            }}</span>
          </h5>
          <button
            type="button"
            class="btn-close"
            data-bs-dismiss="modal"
            aria-label="Close"
          ></button>
        </div>
        <div class="modal-body">
          <img
            v-if="detailProduct.imageUrl"
            :src="detailProduct.imageUrl"
            class="primary-image w-100 mb-3"
            alt="主圖"
          />
          <p>商品描述：{{ detailProduct.description }}</p>
          <p>商品內容：{{ detailProduct.content }}</p>
          <div class="d-flex align-items-baseline">
            <p class="me-2 mb-0 fs-5">{{ detailProduct.price }}</p>
            <p class="text-secondary me-2 mb-0">
              <del>{{ detailProduct.origin_price }}</del>
            </p>
            元 / {{ detailProduct.unit }}
          </div>
          <p class="mt-2 mb-0">
            狀態：
            <span v-if="detailProduct.is_enabled" class="text-success"
              >啟用</span
            >
            <span v-else class="text-danger">未啟用</span>
          </p>
          <!-- 副圖：imagesUrl 可能不存在，用 ?? [] 避免 v-for 出錯 -->
          <div class="d-flex flex-wrap mt-3">
            <template
              v-for="(url, index) in detailProduct.imagesUrl ?? []"
              :key="index"
            >
              <img v-if="url" :src="url" alt="副圖" class="images m-2" />
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  text-align: center;
}

.form-signin {
  width: 100%;
  max-width: 330px;
  padding: 15px;
  margin: auto;
}

/* 細節 Modal 的圖片：contain 讓圖片完整顯示不裁切 */
.primary-image {
  height: 300px;
  object-fit: contain;
}

.images {
  height: 150px;
  object-fit: contain;
}
</style>
