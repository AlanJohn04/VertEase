import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { hasValidFirebaseApiKey } from "../api/firebaseConfig";

async function uriToDataUrl(uri: string): Promise<string> {
  if (uri.startsWith("data:image/")) {
    return uri;
  }
  const response = await fetch(uri);
  const blob = await response.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to read image data"));
    };
    reader.onerror = () => reject(reader.error || new Error("Image read failed"));
    reader.readAsDataURL(blob);
  });
}

/**
 * Uploads profile image to Firebase Storage when configured,
 * or converts to a base64 data URL so it persists cleanly in Neon PostgreSQL.
 */
export const uploadImageToFirebase = async (
  uri: string,
  userId?: string,
  folderName: string = "profileImages"
): Promise<string> => {
  if (!hasValidFirebaseApiKey) {
    return await uriToDataUrl(uri);
  }

  try {
    const response = await fetch(uri);
    const blob = await response.blob();

    const fileExtension = uri.split(".").pop()?.split("?")[0] || "jpg";
    const timestamp = Date.now();
    const fileName = `${folderName}_${userId || timestamp}_${timestamp}.${fileExtension}`;

    const storage = getStorage();
    const storagePath = userId
      ? `${folderName}/${userId}/${fileName}`
      : `${folderName}/${fileName}`;
    const storageRef = ref(storage, storagePath);

    await uploadBytes(storageRef, blob);
    return await getDownloadURL(storageRef);
  } catch (error) {
    console.warn("Firebase Storage upload unavailable, falling back to inline data URL:", error);
    return await uriToDataUrl(uri);
  }
};

/**
 * @param userId
 * @param photoURL
 */
export const deleteOldProfileImage = async (userId: string, photoURL?: string | null): Promise<void> => {
  if (!photoURL || !hasValidFirebaseApiKey || photoURL.startsWith("data:")) return;

  try {
    const storage = getStorage();
    if (photoURL.includes(userId)) {
      const photoRef = ref(storage, photoURL);
      await deleteObject(photoRef);
      console.log("Previous profile image deleted successfully");
    } else {
      console.log("Not deleting image as it may not belong to this user");
    }
  } catch (error) {
    console.error("Error deleting previous profile image:", error);
  }
};
