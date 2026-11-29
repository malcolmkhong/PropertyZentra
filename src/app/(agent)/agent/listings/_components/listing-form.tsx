"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { ImagePlus, Loader2, X, Info } from "lucide-react";
import { cn } from "@/lib/utils";

export type ListingFormValues = {
  title: string;
  description: string;
  listingType: string;
  propertyType: string;
  price: string;
  areaId: string;
  projectId: string;
  address: string;
  postcode: string;
  city: string;
  state: string;
  bedrooms: string;
  bathrooms: string;
  carParks: string;
  builtUp: string;
  landArea: string;
  floor: string;
  totalFloors: string;
  tenure: string;
  furnish: string;
  condition: string;
  occupancy: string;
  facing: string;
  maintenanceFee: string;
  facilities: string[];
  images: string[];
  agentPhone: string;
  agentWhatsapp: string;
  agentEmail: string;
};

const PROPERTY_TYPES = ["CONDOMINIUM", "SERVICED_RESIDENCE", "APARTMENT", "TERRACE", "SEMI_DETACHED", "BUNGALOW", "TOWNHOUSE"];
const TENURES = ["FREEHOLD", "LEASEHOLD", "MALAY_RESERVED"];
const FURNISH = ["FULLY_FURNISHED", "PARTLY_FURNISHED", "UNFURNISHED"];
const CONDITIONS = ["NEW", "RENOVATED", "WELL_MAINTAINED", "NEEDS_REFURBISHMENT", "ORIGINAL"];
const OCCUPANCY = ["VACANT", "OWNER_OCCUPIED", "TENANT_OCCUPIED"];
const FACILITY_OPTIONS = ["Swimming pool", "Gym", "Playground", "BBQ area", "Jogging track", "24-hour security", "CCTV", "Clubhouse", "Tennis court", "Multi-purpose hall", "Lift", "Covered car park", "Mini mart", "Sauna", "Wading pool", "Surau"];
const STATES = ["Selangor", "Kuala Lumpur", "Putrajaya", "Johor", "Penang", "Perak", "Negeri Sembilan", "Melaka", "Kedah", "Kelantan", "Terengganu", "Pahang", "Sabah", "Sarawak"];

const labelize = (v: string) =>
  v.split("_").map((w) => w.charAt(0) + w.slice(1).toLowerCase()).join(" ");

type AreaOption = { id: string; name: string; state: string };
type ProjectOption = { id: string; name: string };

export function ListingForm({
  mode,
  initial,
  areas,
  projects,
  propertyId,
}: {
  mode: "create" | "edit";
  initial: ListingFormValues;
  areas: AreaOption[];
  projects: ProjectOption[];
  propertyId?: string;
}) {
  const router = useRouter();
  const [values, setValues] = useState<ListingFormValues>(initial);
  const [facilityInput, setFacilityInput] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [submitting, startTransition] = useTransition();
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const set = (key: keyof ListingFormValues, value: string) =>
    setValues((v) => ({ ...v, [key]: value }));

  function addFacility(name: string) {
    const n = name.trim();
    if (!n || values.facilities.includes(n) || values.facilities.length >= 24) return;
    setValues((v) => ({ ...v, facilities: [...v.facilities, n] }));
    setFacilityInput("");
  }

  /**
   * Convert any image to WebP in-browser (canvas) and upload to the agent
   * upload API. Mirrors the hero upload pipeline (2 MB, WebP only).
   */
  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const max = 12 - values.images.length;
    if (max <= 0) {
      toast.error("Up to 12 photos per listing.");
      return;
    }
    setUploading(true);
    setUploadProgress(5);
    try {
      const form = new FormData();
      let done = 0;
      for (const file of Array.from(files).slice(0, max)) {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas not supported in this browser.");
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
        if (!blob) throw new Error("Could not convert the image to WebP.");
        if (blob.size > 2 * 1024 * 1024) {
          toast.error(`"${file.name}" compresses to over 2 MB — try a smaller image.`);
          continue;
        }
        form.append("file", new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" }));
        done += 1;
        setUploadProgress(Math.round((done / Math.min(files.length, max)) * 90));
      }
      if (done === 0) {
        setUploading(false);
        return;
      }
      const res = await fetch("/api/agent/uploads", { method: "POST", body: form });
      const data = await res.json().catch(() => null);
      setUploadProgress(100);
      if (!res.ok) {
        toast.error(data?.error || "Upload failed.");
        return;
      }
      const urls: string[] = data.urls ?? [];
      setValues((v) => ({ ...v, images: [...v.images, ...urls].slice(0, 12) }));
      toast.success(`${urls.length} photo${urls.length > 1 ? "s" : ""} uploaded`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const payload = {
        ...values,
        price: parseFloat(values.price),
        bedrooms: parseInt(values.bedrooms || "0", 10),
        bathrooms: parseInt(values.bathrooms || "0", 10),
        carParks: parseInt(values.carParks || "0", 10),
        builtUp: parseFloat(values.builtUp),
        landArea: values.landArea ? parseFloat(values.landArea) : null,
        floor: values.floor ? parseInt(values.floor, 10) : null,
        totalFloors: values.totalFloors ? parseInt(values.totalFloors, 10) : null,
        maintenanceFee: values.maintenanceFee ? parseFloat(values.maintenanceFee) : null,
        areaId: values.areaId || null,
        projectId: values.projectId || null,
        furnish: values.furnish || null,
        condition: values.condition || null,
        occupancy: values.occupancy || null,
        facing: values.facing || null,
        state: values.state || null,
        postcode: values.postcode || null,
        city: values.city || null,
      };
      const res = await fetch(
        mode === "create" ? "/api/agent/listings" : `/api/agent/listings/${propertyId}`,
        {
          method: mode === "create" ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || "Could not save the listing.");
        return;
      }
      if (mode === "create") {
        toast.success("Listing submitted", { description: "It is now pending review by an administrator." });
        router.push("/agent/listings");
      } else {
        if (data?.resubmitted) {
          setStatusNote("Your edits were saved and the listing was resubmitted for review.");
          toast.success("Resubmitted for review");
        } else {
          toast.success("Listing updated");
        }
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-8">
      {/* section: basics */}
      <section className="rounded-lg border bg-card p-5" aria-labelledby="basics-h">
        <h3 id="basics-h" className="font-serif text-base font-semibold">Listing basics</h3>
        <div className="mt-4 grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="title">Listing title *</Label>
            <Input
              id="title"
              required
              minLength={10}
              maxLength={140}
              value={values.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder="e.g. Bright 3R2B condominium next to MRT station"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="description">Description *</Label>
            <Textarea
              id="description"
              required
              minLength={30}
              maxLength={8000}
              rows={6}
              value={values.description}
              onChange={(e) => set("description", e.target.value)}
              placeholder="Describe the unit, condition, nearby amenities and why it is a good deal (min. 30 characters)."
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="listingType">Listing type *</Label>
              <Select value={values.listingType} onValueChange={(v) => set("listingType", v)}>
                <SelectTrigger id="listingType"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="SALE">For sale</SelectItem>
                  <SelectItem value="RENT">For rent</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="propertyType">Property type *</Label>
              <Select value={values.propertyType} onValueChange={(v) => set("propertyType", v)}>
                <SelectTrigger id="propertyType"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PROPERTY_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>{labelize(t)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="price">{values.listingType === "RENT" ? "Monthly rent (RM) *" : "Asking price (RM) *"}</Label>
              <Input
                id="price"
                required
                type="number"
                min="1"
                step="0.01"
                value={values.price}
                onChange={(e) => set("price", e.target.value)}
                placeholder="e.g. 650000"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="areaId">Area</Label>
              <Select value={values.areaId || "none"} onValueChange={(v) => set("areaId", v === "none" ? "" : v)}>
                <SelectTrigger id="areaId"><SelectValue placeholder="Select an area" /></SelectTrigger>
                <SelectContent className="max-h-72">
                  <SelectItem value="none">No specific area</SelectItem>
                  {areas.map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.name} — {a.state}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="projectId">Project / building (optional)</Label>
              <Select value={values.projectId || "none"} onValueChange={(v) => set("projectId", v === "none" ? "" : v)}>
                <SelectTrigger id="projectId"><SelectValue placeholder="Select a project" /></SelectTrigger>
                <SelectContent className="max-h-72">
                  <SelectItem value="none">Not a project listing</SelectItem>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </section>

      {/* section: details */}
      <section className="rounded-lg border bg-card p-5" aria-labelledby="details-h">
        <h3 id="details-h" className="font-serif text-base font-semibold">Property details</h3>
        <div className="mt-4 grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="address">Address *</Label>
            <Input
              id="address"
              required
              minLength={5}
              maxLength={300}
              value={values.address}
              onChange={(e) => set("address", e.target.value)}
              placeholder="Street address"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="postcode">Postcode</Label>
              <Input id="postcode" value={values.postcode} onChange={(e) => set("postcode", e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="city">City</Label>
              <Input id="city" value={values.city} onChange={(e) => set("city", e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="state">State</Label>
              <Select value={values.state || "none"} onValueChange={(v) => set("state", v === "none" ? "" : v)}>
                <SelectTrigger id="state"><SelectValue placeholder="Select state" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not specified</SelectItem>
                  {STATES.map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="grid gap-2">
              <Label htmlFor="bedrooms">Bedrooms *</Label>
              <Input id="bedrooms" required type="number" min="0" max="30" value={values.bedrooms} onChange={(e) => set("bedrooms", e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="bathrooms">Bathrooms *</Label>
              <Input id="bathrooms" required type="number" min="0" max="30" value={values.bathrooms} onChange={(e) => set("bathrooms", e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="carParks">Car parks *</Label>
              <Input id="carParks" required type="number" min="0" max="30" value={values.carParks} onChange={(e) => set("carParks", e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="builtUp">Built-up (sqft) *</Label>
              <Input id="builtUp" required type="number" min="1" value={values.builtUp} onChange={(e) => set("builtUp", e.target.value)} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="grid gap-2">
              <Label htmlFor="landArea">Land area (sqft)</Label>
              <Input id="landArea" type="number" min="0" value={values.landArea} onChange={(e) => set("landArea", e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="floor">Floor</Label>
              <Input id="floor" type="number" min="0" value={values.floor} onChange={(e) => set("floor", e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="totalFloors">Total floors</Label>
              <Input id="totalFloors" type="number" min="0" value={values.totalFloors} onChange={(e) => set("totalFloors", e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="maintenanceFee">Maintenance fee (RM/mth)</Label>
              <Input id="maintenanceFee" type="number" min="0" step="0.01" value={values.maintenanceFee} onChange={(e) => set("maintenanceFee", e.target.value)} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
            <div className="grid gap-2">
              <Label htmlFor="tenure">Tenure *</Label>
              <Select value={values.tenure} onValueChange={(v) => set("tenure", v)}>
                <SelectTrigger id="tenure"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TENURES.map((t) => (
                    <SelectItem key={t} value={t}>{labelize(t)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="furnish">Furnishing</Label>
              <Select value={values.furnish || "none"} onValueChange={(v) => set("furnish", v === "none" ? "" : v)}>
                <SelectTrigger id="furnish"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not specified</SelectItem>
                  {FURNISH.map((t) => (
                    <SelectItem key={t} value={t}>{labelize(t)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="condition">Condition</Label>
              <Select value={values.condition || "none"} onValueChange={(v) => set("condition", v === "none" ? "" : v)}>
                <SelectTrigger id="condition"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not specified</SelectItem>
                  {CONDITIONS.map((t) => (
                    <SelectItem key={t} value={t}>{labelize(t)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="occupancy">Occupancy</Label>
              <Select value={values.occupancy || "none"} onValueChange={(v) => set("occupancy", v === "none" ? "" : v)}>
                <SelectTrigger id="occupancy"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not specified</SelectItem>
                  {OCCUPANCY.map((t) => (
                    <SelectItem key={t} value={t}>{labelize(t)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="facing">Facing</Label>
              <Input id="facing" value={values.facing} onChange={(e) => set("facing", e.target.value)} placeholder="e.g. North" />
            </div>
          </div>
        </div>
      </section>

      {/* section: photos */}
      <section className="rounded-lg border bg-card p-5" aria-labelledby="photos-h">
        <h3 id="photos-h" className="font-serif text-base font-semibold">Photos</h3>
        <p className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          JPG/PNG images are compressed and converted to WebP automatically. Maximum 2 MB per image after compression, up to 12 photos.
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
          aria-hidden="true"
        />
        <div className="mt-4 flex flex-wrap gap-3">
          {values.images.map((url) => (
            <div key={url} className="group relative h-24 w-32 overflow-hidden rounded-md border bg-muted">
              <img src={url} alt="Listing photo" className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => setValues((v) => ({ ...v, images: v.images.filter((u) => u !== url) }))}
                className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                aria-label="Remove photo"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {values.images.length < 12 && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className={cn(
                "flex h-24 w-32 flex-col items-center justify-center gap-1.5 rounded-md border border-dashed bg-muted/40 text-xs text-muted-foreground transition-colors hover:border-bronze hover:text-bronze-dark",
                uploading && "opacity-60"
              )}
            >
              {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
              {uploading ? "Converting…" : "Add photos"}
            </button>
          )}
        </div>
        {uploading && <Progress value={uploadProgress} className="mt-3 h-1.5" aria-label="Upload progress" />}
      </section>

      {/* section: facilities + contact */}
      <section className="rounded-lg border bg-card p-5" aria-labelledby="extras-h">
        <h3 id="extras-h" className="font-serif text-base font-semibold">Facilities &amp; contact shown on the listing</h3>
        <div className="mt-4 grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="facilities">Facilities</Label>
            <div className="flex flex-wrap gap-1.5" aria-label="Selected facilities">
              {values.facilities.map((f) => (
                <span key={f} className="inline-flex items-center gap-1 rounded-full bg-bronze-50 px-2.5 py-1 text-xs font-medium text-bronze-dark">
                  {f}
                  <button type="button" onClick={() => setValues((v) => ({ ...v, facilities: v.facilities.filter((x) => x !== f) }))} aria-label={`Remove ${f}`}>
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              {values.facilities.length === 0 && <span className="text-xs text-muted-foreground">No facilities selected yet.</span>}
            </div>
            <div className="flex gap-2">
              <Input
                id="facilities"
                value={facilityInput}
                onChange={(e) => setFacilityInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addFacility(facilityInput);
                  }
                }}
                placeholder="Type a facility and press Enter"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {FACILITY_OPTIONS.filter((f) => !values.facilities.includes(f)).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => addFacility(f)}
                  className="rounded-full border border-dashed px-2.5 py-1 text-xs text-muted-foreground hover:border-bronze hover:text-bronze-dark"
                >
                  + {f}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="agentPhone">Contact phone</Label>
              <Input id="agentPhone" value={values.agentPhone} onChange={(e) => set("agentPhone", e.target.value)} placeholder="+6012-345 6789" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="agentWhatsapp">WhatsApp number</Label>
              <Input id="agentWhatsapp" value={values.agentWhatsapp} onChange={(e) => set("agentWhatsapp", e.target.value)} placeholder="+6012-345 6789" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="agentEmail">Contact email</Label>
              <Input id="agentEmail" type="email" value={values.agentEmail} onChange={(e) => set("agentEmail", e.target.value)} placeholder="you@agency.my" />
            </div>
          </div>
        </div>
      </section>

      {statusNote && (
        <div className="rounded-md border border-bronze-light bg-bronze-50 px-4 py-3 text-sm text-bronze-dark" role="status">
          {statusNote}
        </div>
      )}

      <div className="flex items-center justify-end gap-3">
        <Button asChild variant="outline" type="button">
          <Link href="/agent/listings">Cancel</Link>
        </Button>
        <Button type="submit" disabled={submitting || uploading} className="bg-bronze text-white hover:bg-bronze-dark">
          {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {mode === "create" ? "Submit for review" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
