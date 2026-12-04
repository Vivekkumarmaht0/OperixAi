PYTHON ?= python
.PHONY: init bootstrap dev lint typecheck test e2e migrate check contracts
init bootstrap dev lint typecheck test e2e migrate check contracts:
	$(PYTHON) scripts/local.py $@
