"use client";

import {
  Bell,
  BellOff,
  Flame,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Send,
  Trash2,
  X
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";

type ProductStatus = "IN_STOCK" | "OUT_OF_STOCK" | "PREORDER" | "QUEUE" | "UNKNOWN";

type Product = {
  id: string;
  name: string;
  url: string;
  source: string;
  sku: string | null;
  price: string | null;
  imageUrl: string | null;
  status: ProductStatus;
  demandScore: number;
  watchCount: number;
  statusChangeCount: number;
  alertsEnabled: boolean;
  isHot: boolean;
  isNewRelease: boolean;
  monitorIntervalMinutes: number;
  lastCheckedAt: string | null;
  lastStatusChangedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type ProductFormState = {
  name: string;
  url: string;
  source: string;
  sku: string;
  price: string;
  imageUrl: string;
  watchCount: string;
  monitorIntervalMinutes: string;
  alertsEnabled: boolean;
  isHot: boolean;
  isNewRelease: boolean;
};

const emptyForm: ProductFormState = {
  name: "",
  url: "",
  source: "pokemon-center",
  sku: "",
  price: "",
  imageUrl: "",
  watchCount: "0",
  monitorIntervalMinutes: "30",
  alertsEnabled: true,
  isHot: false,
  isNewRelease: false
};

const statusClass: Record<ProductStatus, string> = {
  IN_STOCK: "in-stock",
  OUT_OF_STOCK: "out-of-stock",
  PREORDER: "preorder",
  QUEUE: "queue",
  UNKNOWN: "unknown"
};

function productToForm(product: Product): ProductFormState {
  return {
    name: product.name,
    url: product.url,
    source: product.source,
    sku: product.sku ?? "",
    price: product.price ?? "",
    imageUrl: product.imageUrl ?? "",
    watchCount: String(product.watchCount),
    monitorIntervalMinutes: String(product.monitorIntervalMinutes),
    alertsEnabled: product.alertsEnabled,
    isHot: product.isHot,
    isNewRelease: product.isNewRelease
  };
}

function formatDate(value: string | null) {
  if (!value) return "Never";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(value));
}

function displayPrice(value: string | null) {
  return value ? `$${value}` : "Unknown";
}

function statusLabel(status: ProductStatus) {
  return status.replaceAll("_", " ");
}

async function readJson(response: Response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = typeof payload.error === "string" ? payload.error : "Request failed.";
    throw new Error(error);
  }
  return payload;
}

export function AdminDashboard() {
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState<ProductFormState>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState("Loading products...");

  const editingProduct = useMemo(
    () => products.find((product) => product.id === editingId) ?? null,
    [editingId, products]
  );

  async function loadProducts() {
    const payload = await fetch("/api/products", {
      cache: "no-store"
    }).then(readJson);
    setProducts(payload.products);
    setMessage(payload.products.length ? "Products loaded." : "No tracked products yet.");
  }

  useEffect(() => {
    loadProducts().catch((error) => setMessage(error.message));
  }, []);

  function updateForm<K extends keyof ProductFormState>(key: K, value: ProductFormState[K]) {
    setForm((current) => ({
      ...current,
      [key]: value
    }));
  }

  function startEdit(product: Product) {
    setEditingId(product.id);
    setForm(productToForm(product));
    setMessage(`Editing ${product.name}.`);
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm);
  }

  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setMessage(editingId ? "Saving product..." : "Adding product...");

    const payload = {
      ...form,
      sku: form.sku || undefined,
      price: form.price || undefined,
      imageUrl: form.imageUrl || undefined,
      watchCount: Number(form.watchCount || 0),
      monitorIntervalMinutes: Number(form.monitorIntervalMinutes || 30)
    };

    try {
      await fetch(editingId ? `/api/products/${editingId}` : "/api/products", {
        method: editingId ? "PATCH" : "POST",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify(payload)
      }).then(readJson);

      await loadProducts();
      resetForm();
      setMessage(editingId ? "Product saved." : "Product added.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function patchProduct(product: Product, payload: Partial<Product>) {
    setBusyId(product.id);

    try {
      await fetch(`/api/products/${product.id}`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify(payload)
      }).then(readJson);
      await loadProducts();
      setMessage("Product updated.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Update failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function removeProduct(product: Product) {
    setBusyId(product.id);

    try {
      await fetch(`/api/products/${product.id}`, {
        method: "DELETE"
      }).then(readJson);
      await loadProducts();
      if (editingId === product.id) resetForm();
      setMessage("Product removed.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Delete failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function checkNow(product: Product) {
    setBusyId(product.id);
    setMessage(`Checking ${product.name}...`);

    try {
      const payload = await fetch(`/api/products/${product.id}/check-now`, {
        method: "POST"
      }).then(readJson);
      await loadProducts();
      const alertText = payload.alerts?.length ? ` Alerts: ${payload.alerts.length}.` : "";
      setMessage(`Checked ${product.name}.${alertText}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Check failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function testDiscord() {
    setMessage("Sending Discord test alert...");

    try {
      await fetch("/api/test-discord-alert", {
        method: "POST"
      }).then(readJson);
      setMessage("Discord test alert sent.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Discord test failed.");
    }
  }

  return (
    <main className="app-shell">
      <div className="dashboard">
        <header className="topbar">
          <div className="brand">
            <img className="brand-logo" src="/logo-mark.svg" alt="" />
            <div>
              <h1>Pokemonitors</h1>
              <p>Demand scoring and restock signals for tracked card products.</p>
            </div>
          </div>
          <div className="topbar-actions">
            <button className="button secondary" type="button" onClick={loadProducts}>
              <RefreshCw size={17} aria-hidden />
              Refresh
            </button>
            <button className="button secondary" type="button" onClick={testDiscord}>
              <Send size={17} aria-hidden />
              Test Discord
            </button>
          </div>
        </header>

        <section className="dashboard-grid">
          <aside className="tool-panel">
            <div className="panel-title">
              <h2>{editingProduct ? "Edit product" : "Track product"}</h2>
              {editingProduct ? (
                <button className="button icon-only secondary" type="button" title="Cancel edit" onClick={resetForm}>
                  <X size={18} aria-hidden />
                </button>
              ) : null}
            </div>

            <form onSubmit={submitProduct}>
              <div className="form-grid">
                <div className="field full">
                  <label htmlFor="name">Name</label>
                  <input
                    id="name"
                    value={form.name}
                    onChange={(event) => updateForm("name", event.target.value)}
                    required
                  />
                </div>

                <div className="field full">
                  <label htmlFor="url">URL</label>
                  <input
                    id="url"
                    type="url"
                    value={form.url}
                    onChange={(event) => updateForm("url", event.target.value)}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="source">Source</label>
                  <select id="source" value={form.source} onChange={(event) => updateForm("source", event.target.value)}>
                    <option value="pokemon-center">pokemon-center</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="sku">SKU</label>
                  <input id="sku" value={form.sku} onChange={(event) => updateForm("sku", event.target.value)} />
                </div>

                <div className="field">
                  <label htmlFor="price">Price</label>
                  <input
                    id="price"
                    inputMode="decimal"
                    value={form.price}
                    onChange={(event) => updateForm("price", event.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="watchCount">Watch count</label>
                  <input
                    id="watchCount"
                    type="number"
                    min="0"
                    value={form.watchCount}
                    onChange={(event) => updateForm("watchCount", event.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="interval">Interval</label>
                  <input
                    id="interval"
                    type="number"
                    min="15"
                    value={form.monitorIntervalMinutes}
                    onChange={(event) => updateForm("monitorIntervalMinutes", event.target.value)}
                  />
                </div>

                <div className="field full">
                  <label htmlFor="imageUrl">Image URL</label>
                  <input
                    id="imageUrl"
                    type="url"
                    value={form.imageUrl}
                    onChange={(event) => updateForm("imageUrl", event.target.value)}
                  />
                </div>

                <div className="toggle-row">
                  <label className="toggle">
                    <input
                      type="checkbox"
                      checked={form.alertsEnabled}
                      onChange={(event) => updateForm("alertsEnabled", event.target.checked)}
                    />
                    <span className="toggle-label">Alerts</span>
                  </label>
                  <label className="toggle">
                    <input
                      type="checkbox"
                      checked={form.isHot}
                      onChange={(event) => updateForm("isHot", event.target.checked)}
                    />
                    <span className="toggle-label">Hot</span>
                  </label>
                  <label className="toggle">
                    <input
                      type="checkbox"
                      checked={form.isNewRelease}
                      onChange={(event) => updateForm("isNewRelease", event.target.checked)}
                    />
                    <span className="toggle-label">New release</span>
                  </label>
                </div>
              </div>

              <div className="form-actions">
                <button className="button primary" type="submit" disabled={isSubmitting}>
                  {editingProduct ? <Save size={17} aria-hidden /> : <Plus size={17} aria-hidden />}
                  {editingProduct ? "Save" : "Add"}
                </button>
                {editingProduct ? (
                  <button className="button secondary" type="button" onClick={resetForm}>
                    <X size={17} aria-hidden />
                    Cancel
                  </button>
                ) : null}
              </div>
            </form>

            <div className="status-line" role="status">
              {message}
            </div>
          </aside>

          <section className="products-panel">
            <div className="panel-title">
              <h2>Tracked products</h2>
              <span className="badge unknown">{products.length}</span>
            </div>

            <div className="product-list">
              {products.length === 0 ? (
                <div className="empty-state">No products</div>
              ) : (
                products.map((product) => (
                  <article className="product-card" key={product.id}>
                    <div className="product-image">
                      {product.imageUrl ? <img src={product.imageUrl} alt="" /> : product.name.slice(0, 2).toUpperCase()}
                    </div>

                    <div className="product-main">
                      <div className="product-title-row">
                        <h3 className="product-title">
                          <a href={product.url} target="_blank" rel="noreferrer">
                            {product.name}
                          </a>
                        </h3>
                        <span className={`badge ${statusClass[product.status]}`}>{statusLabel(product.status)}</span>
                      </div>

                      <div className="meta-grid">
                        <div className="metric">
                          <span>Demand</span>
                          <strong>{product.demandScore}</strong>
                        </div>
                        <div className="metric">
                          <span>Price</span>
                          <strong>{displayPrice(product.price)}</strong>
                        </div>
                        <div className="metric">
                          <span>Watches</span>
                          <strong>{product.watchCount}</strong>
                        </div>
                        <div className="metric">
                          <span>Changes</span>
                          <strong>{product.statusChangeCount}</strong>
                        </div>
                        <div className="metric">
                          <span>Checked</span>
                          <strong>{formatDate(product.lastCheckedAt)}</strong>
                        </div>
                      </div>
                    </div>

                    <div className="product-actions">
                      <button
                        className="button icon-only secondary"
                        type="button"
                        title="Check now"
                        disabled={busyId === product.id}
                        onClick={() => checkNow(product)}
                      >
                        <RefreshCw size={17} aria-hidden />
                      </button>
                      <button
                        className="button icon-only secondary"
                        type="button"
                        title="Edit"
                        disabled={busyId === product.id}
                        onClick={() => startEdit(product)}
                      >
                        <Pencil size={17} aria-hidden />
                      </button>
                      <button
                        className="button icon-only secondary"
                        type="button"
                        title={product.alertsEnabled ? "Disable alerts" : "Enable alerts"}
                        disabled={busyId === product.id}
                        onClick={() => patchProduct(product, { alertsEnabled: !product.alertsEnabled })}
                      >
                        {product.alertsEnabled ? <Bell size={17} aria-hidden /> : <BellOff size={17} aria-hidden />}
                      </button>
                      <button
                        className="button icon-only secondary"
                        type="button"
                        title={product.isHot ? "Clear hot" : "Mark hot"}
                        disabled={busyId === product.id}
                        onClick={() => patchProduct(product, { isHot: !product.isHot })}
                      >
                        <Flame size={17} aria-hidden />
                      </button>
                      <button
                        className="button icon-only danger"
                        type="button"
                        title="Remove"
                        disabled={busyId === product.id}
                        onClick={() => removeProduct(product)}
                      >
                        <Trash2 size={17} aria-hidden />
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        </section>
      </div>
    </main>
  );
}
