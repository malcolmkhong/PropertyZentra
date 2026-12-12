"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AlertCircle, Bell, Loader2 } from "lucide-react";
import { ApiError, apiErrorMessage, apiJson } from "@/lib/core/api-client";

type AreaOption = { id: string; name: string; slug: string };

type Errors = { target?: string; price?: string; form?: string };

const CREATE_FAILED = "Could not create the alert. Please try again.";

export function NewAlertDialog({ areas }: { areas: AreaOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [targetType, setTargetType] = useState<"PROPERTY" | "AREA">("PROPERTY");
  const [propertySlug, setPropertySlug] = useState("");
  const [areaId, setAreaId] = useState("");
  const [targetPrice, setTargetPrice] = useState("");
  const [condition, setCondition] = useState<"BELOW" | "ABOVE">("BELOW");
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);

  const reset = () => {
    setTargetType("PROPERTY");
    setPropertySlug("");
    setAreaId("");
    setTargetPrice("");
    setCondition("BELOW");
    setErrors({});
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) reset();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const next: Errors = {};
    const price = Number(targetPrice);
    if (targetType === "PROPERTY" && !propertySlug.trim()) next.target = "Enter the listing slug — copy it from the listing page URL.";
    if (targetType === "AREA" && !areaId) next.target = "Choose an area to watch.";
    if (!targetPrice.trim() || !Number.isFinite(price) || price <= 0) next.price = "Enter a target price above RM 0.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      const body =
        targetType === "PROPERTY"
          ? { propertySlug: propertySlug.trim(), targetPrice: price, condition }
          : { areaId, targetPrice: price, condition };
      await apiJson("/api/alerts", { method: "POST", body: JSON.stringify(body) }, CREATE_FAILED);
      toast.success("Alert created", {
        description:
          condition === "BELOW"
            ? `We will email you when the price drops below RM ${price.toLocaleString("en-MY")}.`
            : `We will email you when the price rises above RM ${price.toLocaleString("en-MY")}.`,
      });
      handleOpenChange(false);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        // Unknown listing slug / area: the API names what was not found.
        const message = error.message === CREATE_FAILED ? "We could not find that target." : error.message;
        if (targetType === "PROPERTY") setErrors({ target: message });
        else setErrors({ form: message });
      } else {
        setErrors({ form: apiErrorMessage(error, "Network error — please try again.") });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <Bell className="mr-2 h-4 w-4" /> New alert
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create a price alert</DialogTitle>
          <DialogDescription>
            We check asking prices continuously and email you the moment a target is crossed.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="alert-target-type">Watch</Label>
            <Select
              value={targetType}
              onValueChange={(value) => {
                setTargetType(value as "PROPERTY" | "AREA");
                setErrors({});
              }}
            >
              <SelectTrigger id="alert-target-type" className="w-full">
                <SelectValue placeholder="Choose what to watch" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PROPERTY">A specific listing</SelectItem>
                <SelectItem value="AREA">An entire area</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {targetType === "PROPERTY" ? (
            <div className="space-y-1.5">
              <Label htmlFor="alert-property-slug">Listing slug</Label>
              <Input
                id="alert-property-slug"
                placeholder="e.g. renovated-condo-at-setia-sky-residences-1"
                value={propertySlug}
                onChange={(event) => setPropertySlug(event.target.value)}
                aria-invalid={!!errors.target}
              />
              <p className="text-xs text-muted-foreground">
                Copy the slug from the listing URL — everything after <span className="font-medium">/property/</span>.
              </p>
              {errors.target && <p className="text-xs text-destructive">{errors.target}</p>}
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="alert-area">Area</Label>
              <Select
                value={areaId}
                onValueChange={(value) => {
                  setAreaId(value);
                  setErrors({});
                }}
              >
                <SelectTrigger id="alert-area" className="w-full">
                  <SelectValue placeholder="Choose an area" />
                </SelectTrigger>
                <SelectContent>
                  {areas.map((area) => (
                    <SelectItem key={area.id} value={area.id}>
                      {area.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.target && <p className="text-xs text-destructive">{errors.target}</p>}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="alert-price">Target price (RM)</Label>
              <Input
                id="alert-price"
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                placeholder="e.g. 750000"
                value={targetPrice}
                onChange={(event) => setTargetPrice(event.target.value)}
                aria-invalid={!!errors.price}
              />
              {errors.price && <p className="text-xs text-destructive">{errors.price}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="alert-condition">Condition</Label>
              <Select value={condition} onValueChange={(value) => setCondition(value as "BELOW" | "ABOVE")}>
                <SelectTrigger id="alert-condition" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="BELOW">Below target</SelectItem>
                  <SelectItem value="ABOVE">Above target</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {targetType === "AREA" && condition === "ABOVE" && (
            <div className="rounded-md border bg-muted/50 p-3 text-xs text-muted-foreground">
              Area alerts on &ldquo;above&rdquo; compare against the area&rsquo;s median asking price — useful for tracking
              rapid appreciation.
            </div>
          )}

          {errors.form && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2.5" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <p className="text-sm text-destructive">{errors.form}</p>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Creating...
                </>
              ) : (
                <>
                  <Bell className="mr-2 h-4 w-4" /> Create alert
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
