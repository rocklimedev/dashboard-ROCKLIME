// Use the category-link API as well as the brand API: older servers accept brand
// updates but silently ignore parentCategoryIds. Verify links before reporting success.
export async function saveBrandCategories({ brandId, parentCategoryIds }, baseQuery) {
  const load = async () => {
    const result = await baseQuery('/brand-parent');
    if (result.error) return result;
    if (!Array.isArray(result.data))
      return {
        error: {
          status: 'CUSTOM_ERROR',
          data: { message: 'Could not verify parent category assignments.' },
        },
      };
    return result;
  };
  const initial = await load();
  if (initial.error) return initial;
  const desired = new Set(parentCategoryIds || []);
  if ([...desired].some((id) => !initial.data.some((category) => category.id === id)))
    return {
      error: {
        status: 'CUSTOM_ERROR',
        data: { message: 'A selected parent category no longer exists. Refresh and try again.' },
      },
    };
  const currentIds = (categories) =>
    categories
      .filter((category) => category.brands?.some((entry) => (entry.brand || entry).id === brandId))
      .map((category) => category.id);
  const current = new Set(currentIds(initial.data));
  // Add before removing so a failed attachment leaves the previous membership intact.
  for (const id of desired) {
    if (current.has(id)) continue;
    const result = await baseQuery({
      url: `/brand-parent/${id}/brands`,
      method: 'POST',
      body: { brandIds: [brandId] },
    });
    if (result.error) return result;
  }
  for (const id of current) {
    if (desired.has(id)) continue;
    const result = await baseQuery({
      url: `/brand-parent/${id}/brands/${brandId}`,
      method: 'DELETE',
    });
    if (result.error) return result;
  }
  const verified = await load();
  if (verified.error) return verified;
  const actual = new Set(currentIds(verified.data));
  if (actual.size !== desired.size || [...desired].some((id) => !actual.has(id)))
    return {
      error: {
        status: 'CUSTOM_ERROR',
        data: { message: 'Parent category assignments were not saved. Please retry.' },
      },
    };
  return { data: { parentCategoryIds: [...actual] } };
}
