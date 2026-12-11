import React from "react";
import { Box } from "@mui/material";
import { radius, tokens, type } from "../../theme";
import { staticService } from "../../services";

/** A baseline as a picture on the lightbox, or a quiet dash where there is none. */
export const ScreenPicture: React.FunctionComponent<{
  name: string | null | undefined;
  alt: string;
  width: number;
  height: number;
  testId?: string;
}> = ({ name, alt, width, height, testId }) => (
  <Box
    data-testid={testId}
    sx={{
      width,
      height,
      flexShrink: 0,
      borderRadius: radius.control,
      bgcolor: tokens.lightbox,
      border: `1px solid ${tokens.border}`,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
      color: tokens.textMuted,
      fontSize: type.caption,
    }}
  >
    {name ? (
      <Box
        component="img"
        src={staticService.getImage(name)}
        alt={alt}
        loading="lazy"
        sx={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
      />
    ) : (
      "—"
    )}
  </Box>
);
