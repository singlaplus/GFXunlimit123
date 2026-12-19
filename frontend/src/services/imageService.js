import api from "./api";

export const getImages = (page, limit, category = null, collection = null, search = "", sort = "newest", signal) => {
  return api.get("/images", {
    params: {
      page,
      limit,
      category: category || undefined,
      collection: collection || undefined,
      search: search || undefined,
      sort,
      t: Date.now(),
    },
    signal,
  });
};
export const getRelatedImages = (id) => api.get(`/images/related/${id}`);
export const likeImageRequest = (id) => {
  return api.put(`/images/${id}/like`);
};
export const shareImageRequest = (id) => {
  return api.post(`/images/${id}/share`);
};
export const addFavoriteRequest = (id, token) => {
  return api.post(
    `/favorites/${id}`,
    {},
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
};
export const downloadImageRequest = (
  id,
  token
) => {
  return api.put(
    `/images/${id}/download`,
    {},
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
};
export const viewImageRequest = (id) => {
  return api.put(`/images/${id}/view`);
};