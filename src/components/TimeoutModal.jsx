import React, { useState, useEffect } from "react";
import Box from "@mui/material/Box";
import Modal from "@mui/material/Modal";
import Timeout from "@util/timeout";
import { getEnvDashboardURL } from "@util";

const style = {
  position: "absolute",
  top: "50%",
  left: "50%",
  transform: "translate(-50%, -50%)",
  width: 400,
  bgcolor: "background.paper",
  border: "2px solid #000",
  boxShadow: 24,
  pt: 2,
  px: 4,
  pb: 3,
};

export default function TimeoutModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const timeout = Timeout({ onAboutToExpire: () => setOpen(true) });
    return () => timeout.stop();
  }, []);

  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      aria-labelledby="timeout-modal-title"
      aria-describedby="timeout-modal-description"
    >
      <Box sx={style}>
        <h2 id="timeout-modal-title">Session timed out</h2>
        <p id="timeout-modal-description">Your session is about to expire.</p>
        {getEnvDashboardURL() && (
          <p>
            <b>Returning to patient list...</b>
          </p>
        )}
      </Box>
    </Modal>
  );
}
