from typing import Any
import httpx

from .sequence import STANDARD_AA, validate_protein_sequence


class HelixAPIError(RuntimeError):
    """Raised when the HelixHub API returns an error status."""


class HelixClient:
    """Synchronous client for a HelixHub API instance."""

    def __init__(
        self,
        base_url: str,
        api_key: str | None = None,
        timeout: float = 30.0,
        transport: httpx.BaseTransport | None = None,
    ):
        self.base_url = base_url.rstrip("/") + "/"
        headers = {"Authorization": f"Bearer {api_key}", "X-API-Key": api_key} if api_key else {}
        self._client = httpx.Client(
            base_url=self.base_url,
            headers=headers,
            timeout=timeout,
            transport=transport,
        )

    def __enter__(self) -> "HelixClient":
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    def close(self) -> None:
        self._client.close()

    def _request(self, method: str, path: str, **kwargs: Any) -> dict[str, Any]:
        response = self._client.request(method, path.lstrip("/"), **kwargs)
        try:
            response.raise_for_status()
        except httpx.HTTPStatusError as exc:
            raise HelixAPIError(
                f"HelixHub API returned {response.status_code}: {response.text}"
            ) from exc
        return response.json()

    def health(self) -> dict[str, Any]:
        return self._request("GET", "/health")

    def list_models(self) -> list[dict[str, Any]]:
        return self._request("GET", "/api/v1/models")["items"]

    def validate_sequence(self, sequence: str, sequence_id: str | None = None) -> dict[str, Any]:
        return self._request(
            "POST",
            "/api/v1/sequences/validate",
            json={"sequence": sequence, "sequence_id": sequence_id},
        )

    def create_job(self, task: str, sequence: str, model_id: str) -> dict[str, Any]:
        return self._request(
            "POST",
            "/api/v1/jobs",
            json={"task": task, "sequence": sequence, "model_id": model_id},
        )

    def get_job(self, job_id: str) -> dict[str, Any]:
        return self._request("GET", f"/api/v1/jobs/{job_id}")

    def check_msa_cache(
        self,
        sequence: str,
        database_bundle: str = "uniref90_mgnify_pdb",
    ) -> dict[str, Any]:
        """Validate sequence locally, compute SHA-256, and query MSA cache."""
        validation = validate_protein_sequence(sequence)
        if not validation.valid:
            raise ValueError(f"Invalid protein sequence: {validation.message}")
        return self._request(
            "GET",
            f"/api/v1/msa/cache/{validation.sha256}",
            params={"database_bundle": database_bundle},
        )

    def submit_mutagenesis(
        self,
        sequence: str,
        mutations: list[dict[str, Any]],
        model_id: str = "esm2_t33_650M_UR50D",
        outputs: list[str] | None = None,
    ) -> dict[str, Any]:
        """Pre-validate mutations client-side before queueing an in-silico mutagenesis job."""
        validation = validate_protein_sequence(sequence)
        if not validation.valid:
            raise ValueError(f"Invalid protein sequence: {validation.message}")
        if not mutations:
            raise ValueError("At least one point mutation is required.")

        normalized = validation.normalized_sequence
        seq_len = validation.length
        cleaned_mutations: list[dict[str, Any]] = []

        for mut in mutations:
            position = int(mut["position"])
            wildtype = str(mut["wildtype"]).strip().upper()
            mutant = str(mut["mutant"]).strip().upper()

            if position < 1 or position > seq_len:
                raise ValueError(
                    f"Mutation position {position} is out of bounds for sequence length {seq_len}."
                )
            actual_wt = normalized[position - 1]
            if wildtype != actual_wt:
                raise ValueError(
                    f"Wildtype mismatch at position {position}: expected '{actual_wt}', got '{wildtype}'."
                )
            if mutant not in STANDARD_AA:
                raise ValueError(
                    f"Mutant residue '{mutant}' at position {position} is not a standard amino acid."
                )
            if wildtype == mutant:
                raise ValueError(f"Synonymous mutation {wildtype}{position}{mutant} is not allowed.")

            cleaned_mutations.append(
                {"position": position, "wildtype": wildtype, "mutant": mutant}
            )

        selected_outputs = outputs if outputs is not None else ["logits", "metrics"]
        return self._request(
            "POST",
            "/api/v1/mutagenesis",
            json={
                "sequence": normalized,
                "model_id": model_id,
                "mutations": cleaned_mutations,
                "outputs": selected_outputs,
            },
        )

    def get_mutagenesis_job(self, job_id: str) -> dict[str, Any]:
        return self._request("GET", f"/api/v1/mutagenesis/{job_id}")

    def request_embeddings(
        self,
        sequence: str,
        model_id: str = "esm2_t33_650M_UR50D",
        pooling: str = "mean",
        layers: list[int] | None = None,
        include_projection: bool = False,
    ) -> dict[str, Any]:
        """Validate sequence locally and queue an embedding extraction job."""
        validation = validate_protein_sequence(sequence)
        if not validation.valid:
            raise ValueError(f"Invalid protein sequence: {validation.message}")
        return self._request(
            "POST",
            "/api/v1/embeddings",
            json={
                "sequence": validation.normalized_sequence,
                "model_id": model_id,
                "pooling": pooling,
                "layers": layers if layers is not None else [-1],
                "include_projection": include_projection,
            },
        )
